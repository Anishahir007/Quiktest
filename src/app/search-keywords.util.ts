// src/app/search-keywords.util.ts

/**
 * Generate a slug from a string (for URLs)
 * Example: "Red Silk Kurta" => "red-silk-kurta"
 */
export function slugify(text: string): string {
  return (text || '')
    .toString()
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-') // replace non-alphanumeric with -
    .replace(/^-+|-+$/g, '');    // trim leading/trailing -
}

/**
 * Build keyword array for search indexing
 * Breaks the product name and tags into smaller parts
 */
export function buildKeywords(name: string, tags: string[] = []): string[] {
  const allWords = new Set<string>();

  // Add product name words
  name.split(/\s+/).forEach(w => {
    const word = w.trim().toLowerCase();
    if (word) allWords.add(word);
  });

  // Add tags
  tags.forEach(t => {
    const tag = t.trim().toLowerCase();
    if (tag) allWords.add(tag);
  });

  // Also add partial prefixes for better search
  const prefixes = new Set<string>();
  allWords.forEach(word => {
    for (let i = 1; i <= word.length; i++) {
      prefixes.add(word.substring(0, i));
    }
  });

  return Array.from(new Set([...allWords, ...prefixes]));
}
