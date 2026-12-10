# Deploying to AWS (EC2 + RDS, us-west-2)

Architecture: browser -> HTTPS (Caddy on EC2) -> FastAPI container (also serves the React build) -> **private** RDS PostgreSQL.
The database has no public address; only the EC2 security group can reach port 5432.

Replace `<...>` values. Keep the master password and `app_user` password out of git.

## 1. Network + security groups
```bash
export AWS_REGION=us-west-2
VPC=$(aws ec2 describe-vpcs --filters Name=is-default,Values=true --query 'Vpcs[0].VpcId' --output text)
MYIP=$(curl -s https://checkip.amazonaws.com)

WEB_SG=$(aws ec2 create-security-group --group-name pt-web --description "purchase tracker web" --vpc-id $VPC --query GroupId --output text)
aws ec2 authorize-security-group-ingress --group-id $WEB_SG --protocol tcp --port 80  --cidr 0.0.0.0/0
aws ec2 authorize-security-group-ingress --group-id $WEB_SG --protocol tcp --port 443 --cidr 0.0.0.0/0
aws ec2 authorize-security-group-ingress --group-id $WEB_SG --protocol tcp --port 22  --cidr $MYIP/32   # SSH: your IP only

DB_SG=$(aws ec2 create-security-group --group-name pt-db --description "purchase tracker db" --vpc-id $VPC --query GroupId --output text)
aws ec2 authorize-security-group-ingress --group-id $DB_SG --protocol tcp --port 5432 --source-group $WEB_SG   # only the web SG
```

## 2. RDS PostgreSQL (private, encrypted)
```bash
MASTER_PW=$(openssl rand -base64 24 | tr -d '/+=')   # save it somewhere safe
aws rds create-db-instance --db-instance-identifier pt-db --engine postgres --engine-version 17 \
  --db-instance-class db.t4g.micro --allocated-storage 20 --storage-type gp3 --storage-encrypted \
  --master-username postgres --master-user-password "$MASTER_PW" --db-name purchase_tracker \
  --vpc-security-group-ids $DB_SG --no-publicly-accessible --backup-retention-period 0 --no-multi-az
aws rds wait db-instance-available --db-instance-identifier pt-db
RDS_HOST=$(aws rds describe-db-instances --db-instance-identifier pt-db --query 'DBInstances[0].Endpoint.Address' --output text)
```

## 3. EC2 (Amazon Linux 2023, arm64)
```bash
aws ec2 create-key-pair --key-name pt-key --query KeyMaterial --output text > ~/.ssh/pt-key.pem && chmod 600 ~/.ssh/pt-key.pem
AMI=$(aws ssm get-parameter --name /aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64 --query Parameter.Value --output text)
IID=$(aws ec2 run-instances --image-id $AMI --instance-type t4g.small --key-name pt-key --security-group-ids $WEB_SG \
  --metadata-options HttpTokens=required --query 'Instances[0].InstanceId' --output text)
aws ec2 wait instance-running --instance-ids $IID
ALLOC=$(aws ec2 allocate-address --domain vpc --query AllocationId --output text)
aws ec2 associate-address --instance-id $IID --allocation-id $ALLOC
EIP=$(aws ec2 describe-addresses --allocation-ids $ALLOC --query 'Addresses[0].PublicIp' --output text)
echo "SITE_HOST=${EIP//./-}.sslip.io"
```

## 4. Set up the server
```bash
ssh -i ~/.ssh/pt-key.pem ec2-user@$EIP
sudo dnf install -y docker git postgresql17 && sudo systemctl enable --now docker
sudo mkdir -p /usr/local/lib/docker/cli-plugins
sudo curl -SL https://github.com/docker/compose/releases/latest/download/docker-compose-linux-aarch64 -o /usr/local/lib/docker/cli-plugins/docker-compose
sudo chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
git clone https://github.com/<your-user>/cs348-purchase-tracker.git && cd cs348-purchase-tracker

# Load schema, seed data and the least-privilege role as the master user:
export PGSSLMODE=require PGPASSWORD='<master password>'
psql -h <rds-endpoint> -U postgres -d purchase_tracker -f backend/schema.sql -f backend/seed.sql \
     -v app_password="'<app_user password>'" -f backend/roles.sql

cp deploy/.env.example deploy/.env && chmod 600 deploy/.env && nano deploy/.env   # fill in
cd deploy && sudo docker compose up -d --build
```
Open `https://<SITE_HOST>` and add / edit / delete a purchase, then run the report.

## 5. Cost guard
```bash
aws budgets create-budget --account-id <account-id> --budget '{"BudgetName":"pt-30","BudgetLimit":{"Amount":"30","Unit":"USD"},"TimeUnit":"MONTHLY","BudgetType":"COST"}' \
  --notifications-with-subscribers '[{"Notification":{"NotificationType":"ACTUAL","ComparisonOperator":"GREATER_THAN","Threshold":80,"ThresholdType":"PERCENTAGE"},"Subscribers":[{"SubscriptionType":"EMAIL","Address":"<your-email>"}]}]'
```

## 6. Teardown (after 12/23/2026, the spec requires deleting everything)
```bash
aws ec2 terminate-instances --instance-ids $IID && aws ec2 wait instance-terminated --instance-ids $IID
aws ec2 release-address --allocation-id $ALLOC
aws rds delete-db-instance --db-instance-identifier pt-db --skip-final-snapshot --delete-automated-backups
aws rds wait db-instance-deleted --db-instance-identifier pt-db
aws ec2 delete-security-group --group-id $DB_SG && aws ec2 delete-security-group --group-id $WEB_SG
aws ec2 delete-key-pair --key-name pt-key && rm ~/.ssh/pt-key.pem
aws budgets delete-budget --account-id <account-id> --budget-name pt-30
```
