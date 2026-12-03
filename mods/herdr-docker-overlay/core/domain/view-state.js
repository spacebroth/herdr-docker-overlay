// Only ordinary data crosses overlay lifetimes; native handles and in-flight work do not.
export function snapshotView(view, scrollPosition = null) {
  return {
    ready: view.ready,
    containers: view.containers.map((c) => ({ ...c })),
    error: view.error,
    updatedAt: view.updatedAt,
    selectedId: view.selectedId,
    sidebarHidden: view.sidebarHidden,
    detailsHidden: view.detailsHidden,
    query: view.query,
    stats: { ...view.stats },
    statsAt: view.statsAt,
    logsId: view.logsId,
    logs: view.logs.slice(),
    logsSeq: view.logsSeq,
    follow: view.follow,
    logsReady: view.logsReady,
    logsError: view.logsError,
    logsAt: view.logsAt,
    clearedAt: { ...view.clearedAt },
    scrollPosition,
  };
}

// A plain ScrollHandle can reveal an item, but cannot restore a pixel offset.
// Variable-height wrapped rows make this only an approximation.
export function scrollItemFor(position, count) {
  if (!position || count < 1 || position.height <= 0) return 0;
  return Math.max(0, Math.min(count - 1, Math.floor(position.y / position.height * count)));
}
