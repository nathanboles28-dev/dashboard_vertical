package ca.nova.portal;
/** Only Nathan's own Nova page, and always in view-only mode. */
final class Link {
  static final String HOST = "nathanboles28-dev.github.io";
  static final String BASE = "https://" + HOST + "/dashboard_vertical/";
  /** The cleaned link, or null if it isn't a Nova view link. */
  static String clean(String s) {
    if (s == null) return null;
    s = s.trim();
    int h = s.indexOf('#');
    if (h < 0) return null;
    String page = s.substring(0, h), hash = s.substring(h + 1);
    int q = page.indexOf('?');
    if (q >= 0) page = page.substring(0, q);
    if (page.endsWith("index.html")) page = page.substring(0, page.length() - 10);
    if (!page.endsWith("/")) page += "/";
    if (!page.equals(BASE)) return null;
    if (hash.matches("(?s).*\\s.*")) return null;
    if (!("&" + hash).matches(".*&calkey=[^&]+.*")) return null;
    if (!("&" + hash + "&").contains("&view=1&")) hash = "view=1&" + hash;
    return BASE + "#" + hash;
  }
}
