"""Fungsi keamanan untuk password dan token sesi admin."""

from __future__ import annotations

import hashlib
import hmac
import secrets

SCRYPT_N = 2**14
SCRYPT_R = 8
SCRYPT_P = 1
SCRYPT_DKLEN = 32
SALT_BYTES = 16


def hash_password(password: str) -> str:
    """Meng-hash password memakai scrypt dan menyimpan parameternya."""

    salt = secrets.token_bytes(SALT_BYTES)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=SCRYPT_N,
        r=SCRYPT_R,
        p=SCRYPT_P,
        dklen=SCRYPT_DKLEN,
    )
    return (
        f"scrypt${SCRYPT_N}${SCRYPT_R}${SCRYPT_P}$"
        f"{salt.hex()}${derived.hex()}"
    )


def verify_password(password: str, stored_hash: str) -> bool:
    """Memverifikasi password tanpa membocorkan perbedaan waktu."""

    try:
        algorithm, n_raw, r_raw, p_raw, salt_hex, hash_hex = stored_hash.split("$")
        if algorithm != "scrypt":
            return False
        derived = hashlib.scrypt(
            password.encode("utf-8"),
            salt=bytes.fromhex(salt_hex),
            n=int(n_raw),
            r=int(r_raw),
            p=int(p_raw),
            dklen=len(bytes.fromhex(hash_hex)),
        )
    except (TypeError, ValueError, AttributeError):
        return False
    return hmac.compare_digest(derived.hex(), hash_hex)


def new_session_token() -> str:
    """Token acak yang dikirim ke browser sebagai cookie."""

    return secrets.token_urlsafe(32)


def hash_session_token(token: str) -> str:
    """Hash token untuk disimpan di database."""

    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def new_event_token() -> str:
    """Token acak untuk mengizinkan pembaruan satu kejadian."""

    return secrets.token_urlsafe(32)


def hash_event_token(token: str) -> str:
    """Hash token kejadian untuk disimpan di database."""

    return hashlib.sha256(token.encode("utf-8")).hexdigest()
