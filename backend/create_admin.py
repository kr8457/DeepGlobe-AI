"""Create an administrator interactively without exposing a password in shell history."""

from getpass import getpass
from pymongo import MongoClient
from argon2 import PasswordHasher
from backend.config import setting
from backend.main import Register, now

r = Register(
    name=input("Name: "), email=input("Email: "), password=getpass("Password: ")
)
db = MongoClient(setting("MONGODB_URI", "mongodb://localhost:27017")).deepglobe_ai
db.users.create_index("email", unique=True)
db.users.insert_one(
    dict(
        name=r.name,
        email=str(r.email).lower(),
        password_hash=PasswordHasher().hash(r.password),
        role="admin",
        is_active=True,
        created_at=now(),
    )
)
print("Administrator created")
