import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../src/index.mjs';

class MemoryKV {
    values = new Map();

    async get(key, options) {
        const value = this.values.get(key);
        if (value === undefined) return null;
        return options?.type === 'json' ? JSON.parse(value) : value;
    }

    async put(key, value) {
        this.values.set(key, value);
    }

    async delete(key) {
        this.values.delete(key);
    }
}

function createEnv() {
    return {
        ANNOUNCEMENTS: new MemoryKV(),
        ALLOWED_ORIGIN: 'https://martepul.github.io',
        TELEGRAM_ADMIN_CHAT_ID: '12345',
        TELEGRAM_BOT_TOKEN: 'test-token',
        TELEGRAM_WEBHOOK_SECRET: 'test-secret'
    };
}

function webhookRequest(text, { chatId = 12345, secret = 'test-secret' } = {}) {
    return new Request('https://worker.example/telegram-webhook', {
        method: 'POST',
        headers: { 'X-Telegram-Bot-Api-Secret-Token': secret },
        body: JSON.stringify({
            update_id: 987,
            message: {
                chat: { id: chatId, type: 'private' },
                from: { id: chatId },
                text
            }
        })
    });
}

async function withTelegramMock(callback) {
    const originalFetch = globalThis.fetch;
    const replies = [];
    globalThis.fetch = async (_url, options) => {
        replies.push(JSON.parse(options.body));
        return Response.json({ ok: true });
    };
    try {
        return await callback(replies);
    } finally {
        globalThis.fetch = originalFetch;
    }
}

test('authorized private command publishes text and public endpoint returns it', async () => {
    await withTelegramMock(async (replies) => {
        const env = createEnv();
        const published = await worker.fetch(webhookRequest('/anunciar Reunión a las 19:00'), env);
        assert.equal(published.status, 200);
        const saved = await env.ANNOUNCEMENTS.get('current', { type: 'json' });
        assert.equal(saved.id, '987');
        assert.equal(saved.text, 'Reunión a las 19:00');
        assert.ok(Number.isFinite(Date.parse(saved.createdAt)));
        assert.equal(replies[0].text, 'Anuncio publicado.');

        const response = await worker.fetch(new Request('https://worker.example/announcement', {
            headers: { Origin: 'https://martepul.github.io' }
        }), env);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'https://martepul.github.io');
        assert.equal((await response.json()).announcement.text, 'Reunión a las 19:00');
    });
});

test('rejects invalid webhook secret and unauthorized chat', async () => {
    const env = createEnv();
    assert.equal((await worker.fetch(webhookRequest('/anunciar no', { secret: 'wrong' }), env)).status, 403);
    assert.equal((await worker.fetch(webhookRequest('/anunciar no', { chatId: 999 }), env)).status, 200);
    assert.equal(await env.ANNOUNCEMENTS.get('current'), null);
});

test('clearing command removes the active announcement', async () => {
    await withTelegramMock(async (replies) => {
        const env = createEnv();
        await env.ANNOUNCEMENTS.put('current', JSON.stringify({ text: 'Aviso' }));
        const response = await worker.fetch(webhookRequest('/limpiar'), env);
        assert.equal(response.status, 200);
        assert.equal(await env.ANNOUNCEMENTS.get('current'), null);
        assert.equal(replies[0].text, 'Anuncio eliminado.');
    });
});

test('does not expose announcements to other origins', async () => {
    const response = await worker.fetch(new Request('https://worker.example/announcement', {
        headers: { Origin: 'https://example.com' }
    }), createEnv());
    assert.equal(response.status, 403);
});
