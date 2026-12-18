/** The small subset of next/navigation used by ProjectHubClient. */
export function useRouter() {
  return {
    push(href: string) {
      window.location.hash = href.startsWith("/") ? href : `/${href}`;
    },
    replace(href: string) {
      window.location.replace(`#${href.startsWith("/") ? href : `/${href}`}`);
    },
    back() {
      window.history.back();
    },
  };
}
