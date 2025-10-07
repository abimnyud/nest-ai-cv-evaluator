/* eslint-disable @typescript-eslint/no-unsafe-return */
import { Test, TestingModule } from '@nestjs/testing';
import { ChromaService } from './chroma.service';
import { ConfigService } from '@nestjs/config';
import { GoogleGeminiEmbeddingFunction } from '@chroma-core/google-gemini';
import { ChromaClient, ChromaNotFoundError } from 'chromadb';
import { NotFoundException } from '@nestjs/common';

jest.mock('@chroma-core/google-gemini');
jest.mock('chromadb');

type MockedChromaClient = {
  [K in keyof InstanceType<typeof ChromaClient>]: jest.Mock;
};

describe(ChromaService.name, () => {
  let service: ChromaService;
  let mockChromaInstance: MockedChromaClient;

  beforeEach(async () => {
    jest.clearAllMocks();

    mockChromaInstance = {
      getCollection: jest.fn(),
      getOrCreateCollection: jest.fn(),
      deleteCollection: jest.fn(),
    } as MockedChromaClient;

    (ChromaClient as jest.MockedClass<typeof ChromaClient>).mockImplementation(
      () => mockChromaInstance as any,
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ChromaService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) => {
              if (key === 'GOOGLE_AI_API_KEY') return 'test-api-key';
              if (key === 'CHROMA_HOST') return 'mock-host';
              if (key === 'CHROMA_PORT') return 9999;
              return null;
            }),
          },
        },
      ],
    }).compile();

    service = module.get<ChromaService>(ChromaService);

    service.onModuleInit();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('onModuleInit', () => {
    it('should initialize ChromaClient and GoogleGeminiEmbeddingFunction with config values', () => {
      expect(ChromaClient).toHaveBeenCalledWith({
        host: 'mock-host',
        port: 9999,
      });
      expect(GoogleGeminiEmbeddingFunction).toHaveBeenCalledWith({
        apiKey: 'test-api-key',
      });
    });
  });

  describe('getCollection', () => {
    it('should call client.getCollection with correct parameters and return its result', async () => {
      const collectionName = 'my-collection';
      const mockCollection = { id: '123', name: collectionName };

      mockChromaInstance.getCollection.mockResolvedValue(
        mockCollection as never,
      );

      const result = await service.getCollection({ name: collectionName });

      expect(mockChromaInstance.getCollection).toHaveBeenCalledWith({
        name: collectionName,
      });
      expect(result).toEqual(mockCollection);
    });
  });

  describe('deleteCollection', () => {
    it('should call client.deleteCollection and return true on success', async () => {
      const collectionName = 'my-test-collection';
      mockChromaInstance.deleteCollection.mockResolvedValue(undefined as never);

      const result = await service.deleteCollection(collectionName);

      expect(mockChromaInstance.deleteCollection).toHaveBeenCalledWith({
        name: collectionName,
      });
      expect(result).toBe(true);
    });

    it('should throw NotFoundException if client throws ChromaNotFoundError', async () => {
      const collectionName = 'non-existent-collection';
      // Set up the mock to throw the specific error we want to test
      mockChromaInstance.deleteCollection.mockRejectedValue(
        new ChromaNotFoundError('Collection not found.') as never,
      );

      // Assert that calling the service method results in a rejection with a NotFoundException
      await expect(service.deleteCollection(collectionName)).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.deleteCollection(collectionName)).rejects.toThrow(
        'Collection not found.',
      );
    });
  });

  describe('getOrCreateCollection', () => {
    it('should call client.getOrCreateCollection with all parameters and the embedder', async () => {
      const collectionName = 'new-collection';
      const mockCreatedCollection = { id: '456', name: collectionName };
      mockChromaInstance.getOrCreateCollection.mockResolvedValue(
        mockCreatedCollection as never,
      );

      const result = await service.getOrCreateCollection({
        name: collectionName,
      });

      expect(mockChromaInstance.getOrCreateCollection).toHaveBeenCalled();
      expect(mockChromaInstance.getOrCreateCollection).toHaveBeenCalledWith(
        expect.objectContaining({
          name: collectionName,
          embeddingFunction: expect.any(
            GoogleGeminiEmbeddingFunction,
          ) as GoogleGeminiEmbeddingFunction,
        }),
      );
      expect(result).toEqual(mockCreatedCollection);
    });
  });
});
