"""Make an existing account the super_admin. No password is created or asked for.

1. Sign up on the website as normal and sign in once.
2. Run, with DATABASE_URL pointing at the same database:
       python scripts/create_super_admin.py you@example.com --name "Your Name"

If the account has never signed in here, pass its Supabase user id with
--user-id (Supabase dashboard -> Authentication -> Users).
"""
import argparse
import sys
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.db.models import Citizen, Department, Officer
from app.db.session import SessionLocal
from app.services import audit


def main(argv=None) -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("email")
    parser.add_argument("--name")
    parser.add_argument("--user-id", type=uuid.UUID)
    parser.add_argument("--force", action="store_true", help="add one even if a super_admin already exists")
    args = parser.parse_args(argv)

    db = SessionLocal()
    try:
        if not args.force and db.query(Officer).filter(Officer.role == "super_admin", Officer.is_active.is_(True)).first():
            sys.exit("A super_admin already exists. Ask them to approve you, or pass --force.")
        citizen = db.query(Citizen).filter(Citizen.email == args.email).first()
        user_id = args.user_id or (citizen.id if citizen else None)
        if not user_id:
            sys.exit(f"No account for {args.email} has signed in yet. Sign in once, or pass --user-id.")
        officer = db.query(Officer).filter(Officer.id == user_id).first()
        if not officer:
            department = db.query(Department).filter(Department.name == "Roads").first()
            officer = Officer(
                id=user_id,
                name=args.name or (citizen.name if citizen else args.email.split("@")[0]),
                # The column needs a department; super_admin sees every one.
                department="Roads",
                department_id=department.id if department else None,
            )
            db.add(officer)
        officer.role = "super_admin"
        officer.is_active = True
        db.commit()
        audit.record_audit(
            db, user_id=str(user_id), action="officer.bootstrap_super_admin",
            target_table="officers", record_id=str(user_id),
        )
        print(f"{args.email} is now super_admin. Sign in again or refresh the page.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
