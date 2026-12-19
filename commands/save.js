'use strict';
const { targetID, targetName } = require('../src/core/helpers');

/**
 * Helper function to determine attachment type from event data
 */
function getAttachmentType(attachment) {
  if (!attachment) return 'Unknown';
  
  // Facebook Messenger attachment structure can include:
  // type, url, mime_type, width, height, etc.
  const type = attachment.type || attachment.mime_type || 'Attachment';
  return type;
}

/**
 * Save text, photos, or other content from messages.
 * 
 * Usage:
 *   !save [text] - Save the provided text
 *   !save reply - Save the content of a replied-to message (text + attachments)
 *   !save all - Save all content from the current message
 * 
 * Saved content is stored in the user's data and can be listed with !saves
 */
async function execute(ctx) {
  const user = ctx.user;
  const event = ctx.event;
  const args = ctx.args;
  
  // Initialize user's saved content storage
  user.data = user.data || {};
  user.data.savedContent = user.data.savedContent || {};
  
  // Determine what to save
  let contentToSave = null;
  let saveLabel = '';
  
  // If user provided text arguments directly
  if (args.length > 0) {
    const text = args.join(' ');
    if (text.toLowerCase() === 'reply') {
      // !save reply - save the replied-to message
      if (event.messageReply) {
        contentToSave = buildContentFromMessage(event.messageReply, event.messageReply.senderName);
        saveLabel = `reply from ${event.messageReply.senderName}`;
      } else {
        await ctx.reply('❌ No message to reply to. Use this command as a reply to a message.');
        return;
      }
    } else if (text.toLowerCase() === 'all') {
      // !save all - save everything from current message
      contentToSave = buildContentFromMessage(event, event.senderName);
      saveLabel = `message from ${event.senderName}`;
    } else {
      // !save [text] - save the provided text
      contentToSave = text;
      saveLabel = `text from ${event.senderName}`;
    }
  }
  // If no arguments, save the current message content (text + attachments)
  else {
    const hasBody = event.body && event.body.trim().length > 0;
    const hasAttachments = event.attachment && event.attachment.length > 0;
    
    if (hasBody || hasAttachments) {
      contentToSave = buildContentFromMessage(event, event.senderName);
      saveLabel = `message from ${event.senderName}`;
    } else {
      await ctx.reply(
        '❌ Nothing to save! Usage:\n' +
        `• ${ctx.prefix}save [text] — save text directly\n` +
        `• ${ctx.prefix}save reply — save a replied-to message\n` +
        `• ${ctx.prefix}save all — save current message content`
      );
      return;
    }
  }
  
  // Validate we have content
  if (!contentToSave || contentToSave.trim().length === 0) {
    await ctx.reply('❌ Nothing to save.');
    return;
  }
  
  // Save with timestamp as key
  const timestamp = Date.now();
  user.data.savedContent[timestamp] = {
    content: contentToSave,
    savedAt: timestamp,
    label: saveLabel,
    messageId: event.messageID || 'unknown',
    threadId: event.threadID || 'unknown'
  };
  
  // Trigger store save
  if (typeof ctx.store.saveSoon === 'function') {
    ctx.store.saveSoon();
  }
  
  // Confirm to user
  const charCount = contentToSave.length;
  await ctx.reply(`✅ Saved ${charCount} characters as "${saveLabel}"`);
}

/**
 * Build content string from a message object (handles text and attachments)
 */
function buildContentFromMessage(message, senderName) {
  const parts = [];
  
  // Add sender info
  parts.push(`--- MESSAGE FROM ${senderName} ---`);
  
  // Add body text if present
  if (message.body && message.body.trim()) {
    parts.push(message.body.trim());
  }
  
  // Add attachment info if present
  if (message.attachment && message.attachment.length > 0) {
    message.attachment.forEach((attachment, idx) => {
      const type = getAttachmentType(attachment);
      parts.push(`\n--- ATTACHMENT ${idx + 1}: ${type} ---`);
      if (attachment.url) {
        parts.push(`URL: ${attachment.url}`);
      }
      // Note: In a production bot, you'd download and store the actual file
      // For now we just store the metadata
    });
  }
  
  return parts.join('\n');
}

/**
 * List saved content
 */
async function listSaved(ctx) {
  const user = ctx.user;
  
  if (!user.data || !user.data.savedContent) {
    await ctx.reply('📭 No saved content yet. Use !save to save messages.');
    return;
  }
  
  const saved = user.data.savedContent;
  const keys = Object.keys(saved);
  
  if (keys.length === 0) {
    await ctx.reply('📭 No saved content yet. Use !save to save messages.');
    return;
  }
  
  // Sort by most recent first
  keys.sort((a, b) => b - a);
  
  const lines = keys.slice(0, 20).map((key) => {
    const item = saved[key];
    const date = new Date(item.savedAt).toLocaleString();
    const preview = item.content.slice(0, 80).replace(/\n/g, ' ') + (item.content.length > 80 ? '...' : '');
    return `• ${date} — ${item.label}: ${preview}`;
  });
  
  const total = keys.length;
  const msg = `📋 Your saved content (${total} item${total !== 1 ? 's' : ''}):\n${lines.join('\n')}`;
  
  if (total > 20) {
    await ctx.reply(msg + `\n\n... and ${total - 20} more. Use !save <id> to view a specific item.`);
  } else {
    await ctx.reply(msg);
  }
}

/**
 * View a specific saved item by ID (timestamp)
 */
async function viewSaved(ctx) {
  const user = ctx.user;
  
  if (!ctx.args[0]) {
    await ctx.reply('Usage: !viewsave <timestamp>');
    return;
  }
  
  const timestamp = ctx.args[0];
  
  if (!user.data || !user.data.savedContent || !user.data.savedContent[timestamp]) {
    await ctx.reply('❌ Saved item not found.');
    return;
  }
  
  const item = user.data.savedContent[timestamp];
  const date = new Date(item.savedAt).toLocaleString();
  
  await ctx.reply(`📄 Saved on ${date} — ${item.label}:\n\n${item.content}`);
}

/**
 * Delete a saved item
 */
async function deleteSaved(ctx) {
  const user = ctx.user;
  
  if (!ctx.args[0]) {
    await ctx.reply('Usage: !deletesave <timestamp>');
    return;
  }
  
  const timestamp = ctx.args[0];
  
  if (!user.data || !user.data.savedContent || !user.data.savedContent[timestamp]) {
    await ctx.reply('❌ Saved item not found.');
    return;
  }
  
  delete user.data.savedContent[timestamp];
  
  if (typeof ctx.store.saveSoon === 'function') {
    ctx.store.saveSoon();
  }
  
  await ctx.reply('🗑️ Saved item deleted.');
}

module.exports = [
  {
    name: 'save',
    aliases: ['saveall', 'savemsg'],
    category: 'General',
    cooldown: 3,
    description: 'Save text, photos, or other content from messages',
    usage: 'save [text] | save reply | save all',
    execute
  },
  {
    name: 'saves',
    aliases: ['listsaves', 'saved'],
    category: 'General',
    cooldown: 3,
    description: 'List your saved content',
    usage: 'saves',
    execute: listSaved
  },
  {
    name: 'viewsave',
    aliases: ['showsave'],
    category: 'General',
    cooldown: 3,
    description: 'View a specific saved item by timestamp',
    usage: 'viewsave <timestamp>',
    execute: viewSaved
  },
  {
    name: 'deletesave',
    aliases: ['removesave', 'delsave'],
    category: 'General',
    cooldown: 3,
    description: 'Delete a saved item',
    usage: 'deletesave <timestamp>',
    execute: deleteSaved
  }
];
