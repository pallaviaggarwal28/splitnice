from argon2 import PasswordHasher

ph = PasswordHasher()

def hash_password(password: str) -> str:
    return ph.hash(password)

def verify_password(db_saved_pwd: str, plain_pwd: str):
    return ph.verify(db_saved_pwd, plain_pwd)