-- Creates the dedicated test database alongside salesai_dev (POSTGRES_DB).
SELECT 'CREATE DATABASE salesai_test'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'salesai_test')\gexec

GRANT ALL PRIVILEGES ON DATABASE salesai_test TO salesai;
