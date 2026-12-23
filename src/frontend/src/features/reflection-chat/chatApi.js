import { api } from '../../lib/api.js';

const base = '/api/reflection-chats';
export function createChatApi(request = api) {
  const path = id => `${base}/${encodeURIComponent(id)}`;
  return {
    findScoped: async (context, signal) => {
      const data = await request(`${base}?context=${encodeURIComponent(context)}`, { signal });
      return data.chats.find(chat => chat.context === context);
    },
    scoped: (context, signal) => request(base, { method: 'POST', body: { journal_access_acknowledged: true, context }, signal }),
    create: signal => request(base, { method: 'POST', body: { journal_access_acknowledged: true }, signal }),
    list: (cursor, signal) => request(`${base}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, { signal }),
    read: (id, before, signal) => request(`${path(id)}${before ? `?before_revision=${before}` : ''}`, { signal }),
    access: (id, body, signal) => request(path(id), { method: 'PATCH', body, signal }),
    remove: (id, signal) => request(path(id), { method: 'DELETE', body: {}, signal }),
    send: (id, body, signal) => request(`${path(id)}/turns`, { method: 'POST', body, signal }),
    support: (country, locale, signal) => request(`${base}/support?country=${encodeURIComponent(country)}&locale=${locale}`, { signal }),
  };
}
export const chatApi = createChatApi();
