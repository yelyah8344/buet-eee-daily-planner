/* Reopen PDFs already linked by notebooks, with their saved annotations. */
(function () {
  "use strict";

  const files = window.PlannerLibraryFiles;

  async function openDocument(item, page, record = true) {
    const [file, reading] = await Promise.all([files.read(item.id), files.reading(item.id)]);
    if (!file) throw new Error("This PDF is no longer in the library.");
    const opened = await window.PlannerHandbookReader.open({
      title: item.title,
      fileName: item.filename,
      data: new Uint8Array(await file.arrayBuffer()),
      page: page || reading.lastPage,
      reading: {
        annotations: reading.annotations,
        notebook: (number, note) => window.Notebooks?.fromPdf(item, number, note),
        update: (number, change) => files.setAnnotation(item.id, number, change),
        savePage: (number, opened) => files.setPage(item.id, number, opened ? Date.now() : 0),
      },
    });
    if (opened && record) window.PlannerDashboard?.recordFile({
      sem: item.term, id: "library:" + item.id, title: item.title,
      open: () => openDocument(item, undefined, false),
    });
    return opened;
  }

  window.AcademicLibrary = Object.freeze({
    async openSource(id, page) {
      const item = await files.metadata(id);
      if (!item) throw new Error("This saved PDF is unavailable on this device.");
      return openDocument(item, page);
    },
  });
})();
