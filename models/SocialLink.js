'use strict';

const mongoose = require('mongoose');

/**
 * Undirected friendship link. User IDs are sorted so a pair can only exist
 * once, regardless of which player initiated !friend.
 */
const socialLinkSchema = new mongoose.Schema({
  userA: { type: String, required: true, index: true },
  userB: { type: String, required: true, index: true },
  createdAt: { type: Date, default: Date.now },
}, { timestamps: true });

socialLinkSchema.index({ userA: 1, userB: 1 }, { unique: true });
socialLinkSchema.index({ userB: 1, userA: 1 });

function pairKey(a, b) {
  return [a, b].sort()[0] + ':' + [a, b].sort()[1];
}

module.exports = mongoose.models.SocialLink || mongoose.model('SocialLink', socialLinkSchema);
module.exports.pairKey = pairKey;