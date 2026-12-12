# Anuncios de Telegram

La página se publica en GitHub Pages, así que el token del bot no debe ponerse en el HTML ni en JavaScript. El Worker de Cloudflare recibe los comandos privados del bot y entrega públicamente solo el texto del anuncio activo. El anuncio permanece hasta que se reemplace con `/anunciar` o se elimine con `/limpiar`; el banner se muestra 10 segundos al abrir la página.

## 1. Crear el bot y obtener el chat ID

1. Crea un bot con [@BotFather](https://t.me/BotFather) y guarda su token fuera del repositorio.
2. Abre el bot y envíale `/start`.
3. Desde la raíz del proyecto ejecuta `python3 tools/telegram_setup.py chat-id`. El script solicita el token sin mostrarlo y devuelve el chat ID privado. No compartas el token.

## 2. Preparar Cloudflare Worker y KV

1. En Cloudflare, crea un namespace de Workers KV llamado `ANNOUNCEMENTS`. Copia su ID en `cloudflare-worker/wrangler.toml`, reemplazando `REEMPLAZAR_CON_EL_ID_DE_KV`. Reemplaza también `TELEGRAM_ADMIN_CHAT_ID` por el chat ID obtenido.
2. Desde `cloudflare-worker`, despliega el Worker:

   ```sh
   npx wrangler deploy
   ```

   Guarda la URL `https://...workers.dev` que muestra Wrangler.
3. Configura los secretos de forma interactiva:

   ```sh
   npx wrangler secret put TELEGRAM_BOT_TOKEN
   npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
   ```

   Genera el secreto localmente con `python3 -c "import secrets; print(secrets.token_urlsafe(32))"`. Usa el mismo valor para `TELEGRAM_WEBHOOK_SECRET` y guárdalo para el paso siguiente. No lo pongas en `wrangler.toml`.

## 3. Conectar Telegram y GitHub Pages

1. Registra el webhook; el script vuelve a solicitar el token y el secreto sin mostrarlos:

   ```sh
   python3 tools/telegram_setup.py set-webhook
   ```

   Introduce la URL base del Worker y el mismo `TELEGRAM_WEBHOOK_SECRET`.
2. En `index.html`, asigna a `announcement-api-url` la URL pública del Worker seguida de `/announcement`. Por ejemplo:

   ```html
   <meta name="announcement-api-url" content="https://TU-WORKER.workers.dev/announcement">
   ```

3. Publica los cambios de GitHub Pages. El Worker solo permite lecturas CORS desde `https://martepul.github.io`.

## Uso

- Envía al bot `/anunciar texto del anuncio`. El texto se muestra como contenido plano, no como HTML.
- Envía `/limpiar` para quitar el anuncio activo.
- `/start` muestra la ayuda.
