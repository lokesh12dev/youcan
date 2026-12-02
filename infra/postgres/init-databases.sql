-- Provision isolated automated test database alongside development database.
SELECT 'CREATE DATABASE forge_test'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'forge_test')\gexec
