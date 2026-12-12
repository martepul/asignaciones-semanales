const ANNOUNCEMENT_KEY = 'current';
const WEBHOOK_PATH = '/telegram-webhook';
const ANNOUNCEMENT_PATH = '/announcement';

function jsonResponse(data, status = 200, headers = {}) {
    return new Response(JSON.stringify(data), {
        status,
        headers: {
            'Content-Type': 'application/json; charset=utf-8',
            ...headers
        }
    });
}

function corsHeaders(request, env) {
    const origin = request.headers.get('Origin');
    if (origin && origin !== env.ALLOWED_ORIGIN) return null;

    return {
        'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN,
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Cache-Control': 'no-store',
        'Vary': 'Origin'
    };
}

function matchesSecret(received, expected) {
    if (!received || !expected || received.length !== expected.length) return false;
    let difference = 0;
    for (let index = 0; index < received.length; index += 1) {
        difference |= received.charCodeAt(index) ^ expected.charCodeAt(index);
    }
    return difference === 0;
}

async function sendTelegramReply(env, chatId, text) {
    const response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text })
    });
    if (!response.ok) throw new Error(`Telegram sendMessage failed with HTTP ${response.status}.`);
    const result = await response.json();
    if (!result.ok) throw new Error('Telegram rejected the reply message.');
}

function parseCommand(text) {
    const match = text.trim().match(/^\/([a-z0-9_]+)(?:@[a-z0-9_]+)?(?:\s|$)/i);
    if (!match) return null;
    return {
        command: match[1].toLowerCase(),
        argument: text.trim().slice(match[0].length).trim()
    };
}

async function handleTelegramWebhook(request, env) {
    if (request.method !== 'POST') {
        return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } });
    }
    if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_WEBHOOK_SECRET ||
        !env.TELEGRAM_ADMIN_CHAT_ID || !env.ANNOUNCEMENTS) {
        return new Response('Worker is not configured', { status: 503 });
    }

    const suppliedSecret = request.headers.get('X-Telegram-Bot-Api-Secret-Token');
    if (!matchesSecret(suppliedSecret, env.TELEGRAM_WEBHOOK_SECRET)) {
        return new Response('Forbidden', { status: 403 });
    }

    let update;
    try {
        update = await request.json();
    } catch {
        return new Response('Invalid JSON', { status: 400 });
    }

    const message = update.message;
    if (!message || message.chat?.type !== 'private' ||
        String(message.chat.id) !== String(env.TELEGRAM_ADMIN_CHAT_ID) ||
        String(message.from?.id) !== String(env.TELEGRAM_ADMIN_CHAT_ID)) {
        return new Response('OK');
    }

    const command = typeof message.text === 'string' ? parseCommand(message.text) : null;
    if (!command) return new Response('OK');

    if (command.command === 'anunciar') {
        if (!command.argument) {
            await sendTelegramReply(env, message.chat.id, 'Uso: /anunciar texto del anuncio');
            return new Response('OK');
        }
        const announcement = {
            id: String(update.update_id ?? Date.now()),
            text: command.argument,
            createdAt: new Date().toISOString()
        };
        await env.ANNOUNCEMENTS.put(ANNOUNCEMENT_KEY, JSON.stringify(announcement));
        await sendTelegramReply(env, message.chat.id, 'Anuncio publicado.');
        return new Response('OK');
    }

    if (command.command === 'limpiar') {
        await env.ANNOUNCEMENTS.delete(ANNOUNCEMENT_KEY);
        await sendTelegramReply(env, message.chat.id, 'Anuncio eliminado.');
        return new Response('OK');
    }

    if (command.command === 'start' || command.command === 'ayuda') {
        await sendTelegramReply(env, message.chat.id, 'Usa /anunciar texto para publicar o /limpiar para quitar el anuncio.');
        return new Response('OK');
    }

    await sendTelegramReply(env, message.chat.id, 'Comandos: /anunciar texto, /limpiar');
    return new Response('OK');
}

export default {
    async fetch(request, env) {
        const { pathname } = new URL(request.url);

        if (pathname === ANNOUNCEMENT_PATH) {
            const headers = corsHeaders(request, env);
            if (!headers) return new Response('Origin not allowed', { status: 403 });
            if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
            if (request.method !== 'GET') {
                return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, OPTIONS' } });
            }

            const announcement = await env.ANNOUNCEMENTS.get(ANNOUNCEMENT_KEY, { type: 'json' });
            return jsonResponse({ announcement }, 200, headers);
        }

        if (pathname === WEBHOOK_PATH) return handleTelegramWebhook(request, env);
        return jsonResponse({ error: 'Not found' }, 404);
    }
};
