import { Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ChromaClient,
  ChromaNotFoundError,
  CollectionMetadata,
  CreateCollectionConfiguration,
} from 'chromadb';
import { GoogleGeminiEmbeddingFunction } from '@chroma-core/google-gemini';

@Injectable()
export class ChromaService implements OnModuleInit {
  private _client: ChromaClient;
  private _embedder: GoogleGeminiEmbeddingFunction;

  constructor(private readonly config: ConfigService) {}

  onModuleInit() {
    this._client = new ChromaClient({
      host: this.config.get<string>('CHROMA_HOST') ?? 'localhost',
      port: +(this.config.get<string>('CHROMA_PORT') ?? 8000),
    });
    this._embedder = new GoogleGeminiEmbeddingFunction({
      apiKey: this.config.get<string>('GOOGLE_AI_API_KEY'),
    });
  }

  async deleteCollection(collectionName: string) {
    try {
      await this._client.deleteCollection({ name: collectionName });
    } catch (e) {
      if (e instanceof ChromaNotFoundError) {
        throw new NotFoundException('Collection not found.');
      }
    }

    return true;
  }

  async getCollection({ name }: { name: string }) {
    return this._client.getCollection({ name });
  }

  async getOrCreateCollection({
    name,
    configuration,
    metadata,
  }: {
    name: string;
    configuration?: CreateCollectionConfiguration;
    metadata?: CollectionMetadata;
  }) {
    return this._client.getOrCreateCollection({
      name,
      configuration,
      metadata,
      embeddingFunction: this._embedder,
    });
  }
}
