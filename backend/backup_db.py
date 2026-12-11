"""Consistent SQLite snapshot backup utility for SMARTPOLY production deployments."""

import argparse
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))

from database import backup_database, is_postgres_backend


def main():
    parser = argparse.ArgumentParser(description="Create an online SQLite backup for SMARTPOLY.")
    parser.add_argument("--dest", default=None, help="Backup directory (defaults to SMARTPOLY_BACKUP_DIR or <db_dir>/backups)")
    parser.add_argument("--retain", type=int, default=14, help="Maximum number of recent backups to retain")
    args = parser.parse_args()

    if is_postgres_backend():
        print("DATABASE_URL targets PostgreSQL; use Supabase managed backups or pg_dump instead.")
        return

    snapshot = backup_database(backup_dir=args.dest, retain=args.retain)
    print(f"SQLite backup created: {snapshot.name}")


if __name__ == "__main__":
    main()
