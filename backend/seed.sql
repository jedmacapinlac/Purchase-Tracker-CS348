INSERT INTO categories (name) VALUES
 ('Groceries'), ('Dining'), ('Transport'), ('Entertainment'), ('Shopping');

INSERT INTO stores (name, location) VALUES
 ('Trader Joe''s', 'West Lafayette'),
 ('Target', 'West Lafayette'),
 ('Chipotle', 'Campus'),
 ('Amazon', 'Online'),
 ('Shell', 'State St');

INSERT INTO tags (name) VALUES
 ('essential'), ('treat'), ('recurring'), ('gift'), ('school'), ('online');

INSERT INTO purchases (purchase_date, amount, description, store_id, category_id) VALUES
 ('2026-10-01', 54.20, 'Weekly groceries', 1, 1),
 ('2026-10-02', 12.85, 'Burrito bowl', 3, 2),
 ('2026-10-03', 38.00, 'Gas', 5, 3),
 ('2026-10-05', 89.99, 'Headphones', 4, 5),
 ('2026-10-06', 22.50, 'Movie tickets', 2, 4),
 ('2026-10-08', 61.75, 'Groceries', 1, 1),
 ('2026-10-09', 11.40, 'Lunch', 3, 2),
 ('2026-10-12', 41.00, 'Gas', 5, 3),
 ('2026-10-14', 34.99, 'Textbook', 4, 5),
 ('2026-10-15', 15.00, 'Streaming subscription', 4, 4),
 ('2026-10-17', 48.30, 'Groceries', 1, 1),
 ('2026-10-19', 13.10, 'Dinner', 3, 2),
 ('2026-10-21', 27.80, 'Household items', 2, 5),
 ('2026-10-23', 36.50, 'Gas', 5, 3),
 ('2026-10-25', 72.15, 'Groceries', 1, 1),
 ('2026-10-27', 18.00, 'Concert merch', 4, 4),
 ('2026-10-29', 12.25, 'Lunch', 3, 2),
 ('2026-11-01', 58.90, 'Groceries', 1, 1),
 ('2026-11-02', 15.00, 'Streaming subscription', 4, 4),
 ('2026-11-03', 44.00, 'Gas', 5, 3),
 ('2026-11-04', 29.99, 'Birthday gift', 2, 5),
 ('2026-11-05', 14.75, 'Dinner', 3, 2),
 ('2026-11-06', 66.40, 'Groceries', 1, 1),
 ('2026-11-07', 9.99, 'Game download', 4, 4),
 ('2026-11-08', 31.20, 'Winter jacket liner', 2, 5);

INSERT INTO purchase_tags (purchase_id, tag_id) VALUES
 (1,1),(2,2),(3,1),(4,2),(4,6),(5,2),(6,1),(8,1),(9,5),(9,6),
 (10,3),(10,6),(11,1),(14,1),(15,1),(19,3),(19,6),(21,4),(23,1),(24,2);
