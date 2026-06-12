/* ================================================
   ANIMU — Bangumi API Wrapper
   Tries v0 API first, falls back to legacy API.
   ================================================ */

const API = {
  BASE: 'https://api.bgm.tv',
  UA: 'ANIMU/1.0 (personal use)',

  /**
   * Fetch subject from v0 API, fall back to legacy API.
   */
  async getSubject(id) {
    // Try v0 first (richer metadata)
    try {
      const res = await fetch(`${this.BASE}/v0/subjects/${id}`, {
        headers: { 'User-Agent': this.UA }
      });
      if (res.ok) {
        const data = await res.json();
        // Normalize: v0 uses 'date' instead of 'air_date'
        data.air_date = data.date || data.air_date;
        return data;
      }
    } catch (_) { /* fall through */ }

    // Fallback to legacy API
    const res = await fetch(`${this.BASE}/subject/${id}`, {
      headers: { 'User-Agent': this.UA }
    });
    if (!res.ok) throw new Error(`Subject ${id}: HTTP ${res.status}`);
    return res.json();
  },

  /**
   * Fetch episodes for a subject from v0 API.
   * Falls back to empty array on failure.
   */
  async getEpisodes(subjectId, limit = 200) {
    try {
      const res = await fetch(
        `${this.BASE}/v0/episodes?subject_id=${subjectId}&limit=${limit}&offset=0`,
        { headers: { 'User-Agent': this.UA } }
      );
      if (res.ok) {
        const json = await res.json();
        return json.data || [];
      }
    } catch (_) { /* fall through */ }
    return [];
  },

  /**
   * Fetch complete subject data including episodes.
   */
  async getSubjectWithEpisodes(id) {
    const [subject, episodes] = await Promise.all([
      this.getSubject(id),
      this.getEpisodes(id)
    ]);
    subject._episodes = episodes;
    return subject;
  },

  /**
   * Search subjects on bangumi.
   */
  async searchSubjects(keyword, limit = 15) {
    const res = await fetch(
      `${this.BASE}/search/subject/${encodeURIComponent(keyword)}?type=2&responseGroup=large&max_results=${limit}`,
      { headers: { 'User-Agent': this.UA } }
    );
    if (!res.ok) throw new Error(`Search failed: HTTP ${res.status}`);
    const json = await res.json();
    return (json.list || []).filter(item => item.type === 2);
  },

  /**
   * Fetch multiple subjects concurrently.
   */
  async getSubjects(ids) {
    const results = await Promise.allSettled(
      ids.map(id => this.getSubject(id))
    );
    return results
      .filter(r => r.status === 'fulfilled')
      .map(r => r.value);
  },

  /**
   * Get image URL from subject data.
   */
  getImageUrl(subject, size = 'large') {
    if (!subject || !subject.images) return '';
    const img = subject.images;
    const url = img[size] || img.common || img.medium || img.small || img.grid || '';
    if (!url) return '';
    return url.startsWith('//') ? 'https:' + url : url.replace('http://', 'https://');
  },

  /**
   * Format date: 1995年10月4日
   */
  formatDate(dateStr) {
    if (!dateStr || dateStr === '0000-00-00') return '未定档';
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      return `${parts[0]}年${parseInt(parts[1])}月${parseInt(parts[2])}日`;
    }
    return dateStr;
  },

  /**
   * Short date: YYYY-MM-DD
   */
  formatDateShort(dateStr) {
    if (!dateStr || dateStr === '0000-00-00') return '未定档';
    return dateStr;
  },

  /**
   * Extract air date from subject.
   */
  getAirDate(subject) {
    return subject.air_date || subject.date || '';
  },

  /**
   * Fetch scraped comments for an episode from our proxy server.
   */
  async getEpisodeComments(epId) {
    const res = await fetch(`/api/comments/${epId}`);
    if (!res.ok) throw new Error(`Comments ${epId}: HTTP ${res.status}`);
    return res.json();
  },

  getEpisodeUrl(epId) {
    return `https://bangumi.tv/ep/${epId}`;
  },

  getSubjectUrl(id) {
    return `https://bangumi.tv/subject/${id}`;
  }
};
