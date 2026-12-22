/* Points pdfjs-dist at a worker bundled by Storybook, so a PDF story makes
   no request to a CDN. Hosts do the same through `configurePdfWorker`. */
export const configureStoryPdfWorker = async (): Promise<void> => {
  const [{ GlobalWorkerOptions }, { default: workerUrl }] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  GlobalWorkerOptions.workerSrc = workerUrl;
};
