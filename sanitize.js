const sanitizeHtml = require('sanitize-html');

const ALLOWED_TAGS = [
  'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'br', 'hr',
  'p', 'div', 'span', 'blockquote',
  'ul', 'ol', 'li',
  'h1', 'h2', 'h3', 'h4',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
  'a',
];

function cleanHtml(html) {
  return sanitizeHtml(String(html || ''), {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      a: ['href'],
      td: ['colspan', 'rowspan'],
      th: ['colspan', 'rowspan'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
  });
}

function plainText(html) {
  return String(html || '').replace(/<[^>]*>/g, '').trim();
}

module.exports = { cleanHtml, plainText };
