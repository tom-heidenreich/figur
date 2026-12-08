/** Where a published figure is in the paper, as far as the extraction knows it. */
export type FigureRef = {
  figureId?: string; // figure number as in the paper, e.g. "2" or "S1"; undefined if unknown
  panelId?: string; // e.g. "a"; undefined for the whole figure
  page?: number; // 1-based
  caption?: string;
};

export type Figure = {
  name: string;
  data: Uint8Array<ArrayBufferLike>;
  ref?: FigureRef;
  /**
   * Words inside the figure, as the extraction read them from the document's text
   * layer (e.g. axis labels, legends); undefined if the extraction doesn't provide them.
   * Rasterized figures have none, and rotated text may be split into fragments.
   */
  text?: string[];
};

export type FigurePair = {
  publishedFigure: Figure;
  generatedFigure: Figure;
};

export type ComparedFigurePair = FigurePair & { similarityScore: number };
