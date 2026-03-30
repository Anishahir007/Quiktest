// Reusable keyword builder for Firestore typeahead
export function buildKeywords(name: string, tags: string[] = []) {
    const toks = new Set<string>();
    const add = (s: string) => {
      s = (s || '').trim().toLowerCase();
      if (!s) return;
      toks.add(s);
      // add simple prefixes for typeahead
      for (let i = 1; i <= Math.min(12, s.length); i++) toks.add(s.slice(0, i));
    };
    (name || '').split(/[\s\-_/|]+/).forEach(add);
    (tags || []).forEach(add);
    return Array.from(toks);
  }
  
  // optional: simple slugify for product URLs
  export function slugify(s: string) {
    return (s || '')
      .toLowerCase()
      .trim()
      .replace(/['"]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)+/g, '');
  }
  