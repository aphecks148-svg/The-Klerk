'use strict';

const { findMediaMessage } = require('./adapter');

function mediaFilename(type, data) {
  if (data.fileName) return data.fileName;
  const extension = {
    imageMessage: '.jpg',
    videoMessage: '.mp4',
    audioMessage: '.ogg',
    documentMessage: '.bin',
    stickerMessage: '.webp',
  }[type] || '.bin';
  return `media-${Date.now()}${extension}`;
}

/**
 * Download the media on a normalized event. Returns null for text-only events.
 * Never throws on a failed download; returns { error } so the caller can decide.
 */
async function downloadMedia(sock, event) {
  const media = event?.media?.[0];
  if (!media) return null;

  const found = findMediaMessage(event?.raw?.message);
  if (!found) return { error: 'media envelope not found' };

  const download = typeof sock?.downloadMediaMessage === 'function'
    ? sock.downloadMediaMessage.bind(sock)
    : (await require('@whiskeysockets/baileys')).downloadMediaMessage;

  try {
    const buffer = await download(event.raw, 'downloadable');
    if (!buffer || buffer.length === 0) return { error: 'empty media' };
    return {
      buffer,
      mimeType: media.mimeType || found.data.mimetype || null,
      fileName: media.fileName || mediaFilename(found.field, found.data),
      type: media.type,
    };
  } catch (err) {
    return { error: err.message || 'download failed' };
  }
}

module.exports = { downloadMedia, mediaFilename };
