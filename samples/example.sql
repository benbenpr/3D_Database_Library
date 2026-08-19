-- ---------------------------------------------------------------------------
-- Bibliotheca — a small lending-library database.
--
-- This is the sample schema behind "Explore a sample library" on the entrance
-- card. It is written in MySQL syntax on purpose: AUTO_INCREMENT, ENUM and
-- DECIMAL are all things SQLite has no direct equivalent for, so loading it
-- exercises the sqlglot transpilation in main.py rather than just reading a
-- file SQLite could already have run.
--
-- Shape it is meant to show off, one shelf per table:
--   authors 1--* books          a plain one-to-many
--   books  *--* genres          a many-to-many through book_genres
--   loans                       a join table with three foreign keys at once
-- ---------------------------------------------------------------------------

CREATE TABLE authors (
    author_id   INT AUTO_INCREMENT PRIMARY KEY,
    full_name   VARCHAR(120) NOT NULL,
    country     VARCHAR(60),
    born_year   INT
);

CREATE TABLE genres (
    genre_id    INT AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(60) NOT NULL UNIQUE,
    description VARCHAR(200)
);

CREATE TABLE staff (
    staff_id    INT AUTO_INCREMENT PRIMARY KEY,
    full_name   VARCHAR(120) NOT NULL,
    role        VARCHAR(60) NOT NULL,
    hired_on    DATE
);

CREATE TABLE members (
    member_id   INT AUTO_INCREMENT PRIMARY KEY,
    full_name   VARCHAR(120) NOT NULL,
    email       VARCHAR(120) NOT NULL UNIQUE,
    joined_on   DATE NOT NULL,
    membership  ENUM('standard', 'student', 'staff') DEFAULT 'standard'
);

CREATE TABLE books (
    book_id         INT AUTO_INCREMENT PRIMARY KEY,
    title           VARCHAR(200) NOT NULL,
    author_id       INT NOT NULL,
    isbn            VARCHAR(20) UNIQUE,
    published_year  INT,
    shelf_code      VARCHAR(10),
    book_condition  ENUM('new', 'good', 'worn', 'damaged') DEFAULT 'good',
    copies_total    INT NOT NULL DEFAULT 1,
    FOREIGN KEY (author_id) REFERENCES authors(author_id)
);

CREATE TABLE book_genres (
    book_id     INT NOT NULL,
    genre_id    INT NOT NULL,
    FOREIGN KEY (book_id) REFERENCES books(book_id),
    FOREIGN KEY (genre_id) REFERENCES genres(genre_id)
);

CREATE TABLE loans (
    loan_id     INT AUTO_INCREMENT PRIMARY KEY,
    book_id     INT NOT NULL,
    member_id   INT NOT NULL,
    staff_id    INT,
    borrowed_on DATE NOT NULL,
    due_on      DATE NOT NULL,
    returned_on DATE,
    late_fee    DECIMAL(6, 2) DEFAULT 0.00,
    FOREIGN KEY (book_id) REFERENCES books(book_id),
    FOREIGN KEY (member_id) REFERENCES members(member_id),
    FOREIGN KEY (staff_id) REFERENCES staff(staff_id)
);

CREATE INDEX idx_books_author ON books (author_id);
CREATE INDEX idx_loans_member ON loans (member_id);
CREATE INDEX idx_loans_borrowed ON loans (borrowed_on);

-- ---------------------------------------------------------------------------
-- Sample data. Enough rows that the SQL console returns something worth
-- reading: joins across three tables, overdue loans, fees that add up.
-- ---------------------------------------------------------------------------

INSERT INTO authors (author_id, full_name, country, born_year) VALUES
    (1, 'Ursula K. Le Guin',   'United States', 1929),
    (2, 'Jorge Luis Borges',   'Argentina',     1899),
    (3, 'Italo Calvino',       'Italy',         1923),
    (4, 'Toni Morrison',       'United States', 1931),
    (5, 'Jose Saramago',       'Portugal',      1922),
    (6, 'Octavia E. Butler',   'United States', 1947),
    (7, 'Haruki Murakami',     'Japan',         1949),
    (8, 'Chinua Achebe',       'Nigeria',       1930);

INSERT INTO genres (genre_id, name, description) VALUES
    (1, 'Science Fiction', 'Speculative futures and imagined technologies'),
    (2, 'Magical Realism', 'The impossible treated as ordinary'),
    (3, 'Literary Fiction','Character-driven, style-forward novels'),
    (4, 'Short Stories',   'Collections of shorter works'),
    (5, 'Essays',          'Non-fiction prose and criticism'),
    (6, 'Fantasy',         'Secondary worlds and invented myth');

INSERT INTO staff (staff_id, full_name, role, hired_on) VALUES
    (1, 'Amelia Rocha',   'Head Librarian',    '2016-03-01'),
    (2, 'Tomas Ferreira', 'Circulation Desk',  '2019-09-15'),
    (3, 'Nadia Osei',     'Archivist',         '2021-01-11'),
    (4, 'Peter Lindqvist','Circulation Desk',  '2023-06-05');

INSERT INTO members (member_id, full_name, email, joined_on, membership) VALUES
    (1,  'Clara Mendes',    'clara.mendes@example.org',   '2021-02-14', 'standard'),
    (2,  'Rui Patricio',    'rui.p@example.org',          '2021-08-30', 'student'),
    (3,  'Ines Almeida',    'ines.almeida@example.org',   '2022-01-09', 'student'),
    (4,  'Daniel Okafor',   'd.okafor@example.org',       '2022-05-21', 'standard'),
    (5,  'Sofia Marques',   'sofia.m@example.org',        '2022-11-03', 'staff'),
    (6,  'Henrique Dias',   'h.dias@example.org',         '2023-03-17', 'standard'),
    (7,  'Yuki Tanaka',     'yuki.tanaka@example.org',    '2023-07-28', 'student'),
    (8,  'Marta Silveira',  'marta.s@example.org',        '2024-01-12', 'standard'),
    (9,  'Andre Nogueira',  'andre.n@example.org',        '2024-04-02', 'student'),
    (10, 'Beatriz Fonseca', 'beatriz.f@example.org',      '2024-09-19', 'standard');

INSERT INTO books (book_id, title, author_id, isbn, published_year, shelf_code, book_condition, copies_total) VALUES
    (1,  'The Left Hand of Darkness', 1, '978-0441478125', 1969, 'A-101', 'good',    3),
    (2,  'The Dispossessed',          1, '978-0060512750', 1974, 'A-102', 'worn',    2),
    (3,  'A Wizard of Earthsea',      1, '978-0547773742', 1968, 'A-103', 'good',    4),
    (4,  'Ficciones',                 2, '978-0802130303', 1944, 'B-210', 'worn',    2),
    (5,  'The Aleph',                 2, '978-0142437889', 1949, 'B-211', 'good',    1),
    (6,  'Invisible Cities',          3, '978-0156453806', 1972, 'B-212', 'new',     3),
    (7,  'If on a Winters Night',     3, '978-0156439619', 1979, 'B-213', 'good',    2),
    (8,  'Beloved',                   4, '978-1400033416', 1987, 'C-301', 'good',    3),
    (9,  'Song of Solomon',           4, '978-1400033423', 1977, 'C-302', 'damaged', 1),
    (10, 'Blindness',                 5, '978-0156007757', 1995, 'C-303', 'good',    4),
    (11, 'The Cave',                  5, '978-0156032858', 2000, 'C-304', 'new',     2),
    (12, 'Kindred',                   6, '978-0807083697', 1979, 'D-410', 'good',    3),
    (13, 'Parable of the Sower',      6, '978-1538732182', 1993, 'D-411', 'new',     5),
    (14, 'Norwegian Wood',            7, '978-0375704024', 1987, 'D-412', 'worn',    2),
    (15, 'Kafka on the Shore',        7, '978-1400079278', 2002, 'D-413', 'good',    3),
    (16, 'Things Fall Apart',         8, '978-0385474542', 1958, 'E-500', 'good',    4);

INSERT INTO book_genres (book_id, genre_id) VALUES
    (1, 1), (1, 3), (2, 1), (2, 3), (3, 6), (4, 2), (4, 4), (5, 2), (5, 4),
    (6, 2), (6, 3), (7, 3), (8, 3), (9, 3), (10, 2), (10, 3), (11, 2),
    (12, 1), (12, 3), (13, 1), (14, 3), (15, 2), (15, 3), (16, 3);

INSERT INTO loans (loan_id, book_id, member_id, staff_id, borrowed_on, due_on, returned_on, late_fee) VALUES
    (1,  1,  1, 2, '2025-01-06', '2025-01-27', '2025-01-24', 0.00),
    (2,  4,  2, 2, '2025-01-10', '2025-01-31', '2025-02-06', 3.00),
    (3,  8,  3, 1, '2025-02-03', '2025-02-24', '2025-02-20', 0.00),
    (4,  13, 4, 4, '2025-02-11', '2025-03-04', NULL,         0.00),
    (5,  6,  5, 2, '2025-02-18', '2025-03-11', '2025-03-09', 0.00),
    (6,  10, 6, 3, '2025-03-02', '2025-03-23', '2025-04-01', 4.50),
    (7,  3,  7, 2, '2025-03-14', '2025-04-04', '2025-04-02', 0.00),
    (8,  15, 8, 4, '2025-03-27', '2025-04-17', NULL,         0.00),
    (9,  2,  9, 1, '2025-04-05', '2025-04-26', '2025-04-30', 2.00),
    (10, 12, 10,2, '2025-04-19', '2025-05-10', '2025-05-08', 0.00),
    (11, 16, 1, 3, '2025-05-02', '2025-05-23', '2025-05-19', 0.00),
    (12, 5,  3, 2, '2025-05-16', '2025-06-06', NULL,         0.00),
    (13, 14, 4, 4, '2025-05-28', '2025-06-18', '2025-06-27', 4.50),
    (14, 9,  6, 1, '2025-06-09', '2025-06-30', '2025-06-25', 0.00),
    (15, 11, 7, 2, '2025-06-21', '2025-07-12', NULL,         0.00),
    (16, 7,  8, 3, '2025-07-04', '2025-07-25', '2025-07-22', 0.00),
    (17, 13, 2, 2, '2025-07-15', '2025-08-05', '2025-08-11', 3.00),
    (18, 1,  9, 4, '2025-07-30', '2025-08-20', NULL,         0.00);

-- A view, to show that the schema map and the SQL console handle more than
-- plain tables.
CREATE VIEW overdue_loans AS
SELECT l.loan_id, m.full_name AS member, b.title AS book, l.due_on, l.late_fee
FROM loans l
JOIN members m ON m.member_id = l.member_id
JOIN books b ON b.book_id = l.book_id
WHERE l.returned_on IS NULL OR l.returned_on > l.due_on;
