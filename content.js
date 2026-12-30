// Pure data transformations shared by the website and tests.
export function validateContent(data) {
  if (!data || typeof data.profile?.name !== 'string' || !Array.isArray(data.projects) || !Array.isArray(data.conversations)) throw new Error('内容文件需要 profile、projects 和 conversations 字段。');
  for (const p of data.projects) {
    if (!p || typeof p.name !== 'string' || typeof p.description !== 'string' || !Array.isArray(p.tags) || p.tags.some(t => typeof t !== 'string')) throw new Error('项目字段格式不正确。');
  }
  const ids = new Set();
  for (const c of data.conversations) {
    if (!c || typeof c.id !== 'string' || !c.id || ids.has(c.id) || typeof c.title !== 'string' || typeof c.markdown !== 'string' || !Array.isArray(c.tags) || c.tags.some(t => typeof t !== 'string') || typeof c.summary !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(c.date)) throw new Error('对话字段格式不正确，或 ID 重复。');
    ids.add(c.id);
  }
  return data;
}
export function importChatGPT(data) {
  const list = Array.isArray(data) ? data : data?.mapping ? [data] : null;
  if (!list) throw new Error('请选择 ChatGPT 导出的 conversations.json 文件。');
  const result = [];
  for (const item of list) {
    if (!item?.mapping || !item.current_node) continue;
    const chain = [], visited = new Set();
    let id = item.current_node;
    while (id && item.mapping[id] && !visited.has(id)) {
      visited.add(id);
      const node = item.mapping[id];
      chain.unshift(node.message);
      id = node.parent;
    }
    const messages = chain.filter(m => m && ['user', 'assistant'].includes(m.author?.role) && !m.metadata?.is_visually_hidden_from_conversation && (!m.channel || m.channel === 'final') && (!m.recipient || m.recipient === 'all'));
    const markdown = messages.map(m => {
      const parts = m.content?.parts;
      const text = Array.isArray(parts) ? parts.map(p => typeof p === 'string' ? p : '[非文本内容未导入]').join('\n\n') : '[非文本内容未导入]';
      return `## ${m.author.role === 'user' ? '我' : 'ChatGPT'}\n\n${text}`;
    }).join('\n\n---\n\n');
    if (!markdown) continue;
    const stamp = new Date(Number(item.create_time) * 1000);
    result.push({ title: String(item.title || '未命名对话'), date: Number.isNaN(stamp.getTime()) ? new Date().toISOString().slice(0,10) : stamp.toISOString().slice(0,10), markdown });
  }
  if (!result.length) throw new Error('没有找到可导入的对话。需要包含 mapping 和 current_node 的 ChatGPT 导出文件。');
  return result;
}
export function mergeConversation(data, conversation) {
  return validateContent({...data, conversations: [conversation, ...data.conversations.filter(c => c.id !== conversation.id)]});
}
