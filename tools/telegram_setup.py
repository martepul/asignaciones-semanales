#!/usr/bin/env python3
import argparse
import getpass
import json
import re
import sys
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


def telegram_api(token, method, parameters=None):
    url = f"https://api.telegram.org/bot{token}/{method}"
    data = urlencode(parameters or {}).encode() if parameters is not None else None
    request = Request(url, data=data, method="POST" if data is not None else "GET")

    try:
        with urlopen(request, timeout=20) as response:
            result = json.load(response)
    except HTTPError as error:
        print(f"Telegram rechazó la solicitud (HTTP {error.code}).", file=sys.stderr)
        raise SystemExit(1) from None
    except URLError:
        print("No se pudo conectar con Telegram.", file=sys.stderr)
        raise SystemExit(1) from None

    if not result.get("ok"):
        print("Telegram respondió con un error. Revisa el token y vuelve a intentar.", file=sys.stderr)
        raise SystemExit(1)
    return result.get("result")


def show_admin_chat_id():
    token = getpass.getpass("Token del bot: ").strip()
    updates = telegram_api(token, "getUpdates")
    chat_ids = {
        str(message["chat"]["id"])
        for update in updates
        for message in [update.get("message", {})]
        if message.get("chat", {}).get("type") == "private"
    }
    if not chat_ids:
        print("No hay mensajes privados. Envía /start al bot y ejecuta este comando otra vez.")
        return

    print("Chat ID privado (configúralo como TELEGRAM_ADMIN_CHAT_ID):")
    for chat_id in sorted(chat_ids):
        print(chat_id)


def set_webhook():
    token = getpass.getpass("Token del bot: ").strip()
    worker_url = input("URL base del Worker (https://...workers.dev): ").strip().rstrip("/")
    secret = getpass.getpass("TELEGRAM_WEBHOOK_SECRET: ").strip()

    if not worker_url.startswith("https://"):
        print("La URL del Worker debe empezar con https://.", file=sys.stderr)
        raise SystemExit(2)
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,256}", secret):
        print("El secreto debe tener entre 1 y 256 caracteres: letras, números, guion o guion bajo.", file=sys.stderr)
        raise SystemExit(2)

    telegram_api(token, "setWebhook", {
        "url": f"{worker_url}/telegram-webhook",
        "secret_token": secret
    })
    print("Webhook configurado.")


def main():
    parser = argparse.ArgumentParser(description="Configura de forma interactiva el bot de anuncios.")
    parser.add_argument("action", choices=("chat-id", "set-webhook"))
    action = parser.parse_args().action
    if action == "chat-id":
        show_admin_chat_id()
    else:
        set_webhook()


if __name__ == "__main__":
    main()
