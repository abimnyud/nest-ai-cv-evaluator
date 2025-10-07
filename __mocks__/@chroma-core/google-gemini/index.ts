const mockModule = jest.createMockFromModule<
  typeof import('@chroma-core/google-gemini')
>('@chroma-core/google-gemini');

export const GoogleGeminiEmbeddingFunction = jest.mocked(
  mockModule.GoogleGeminiEmbeddingFunction,
);
