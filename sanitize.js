const sanitizeHtml = require('sanitize-html');

const ALLOWED_TAGS = [
  'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'sup', 'sub', 'br', 'hr',
  'p', 'div', 'span', 'blockquote',
  'ul', 'ol', 'li',
  'h1', 'h2', 'h3', 'h4',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
  'a', 'font',
];

function cleanHtml(html) {
  return sanitizeHtml(String(html || ''), {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      a: ['href'],
      td: ['colspan', 'rowspan'],
      th: ['colspan', 'rowspan'],
      // Font style/size/color produced by the editor toolbar. Attribute
      // values are escaped by the sanitizer, so these cannot inject script.
      font: ['face', 'size', 'color'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
  });
}

function plainText(html) {
  return String(html || '').replace(/<[^>]*>/g, '').trim();
}

module.exports = { cleanHtml, plainText };
