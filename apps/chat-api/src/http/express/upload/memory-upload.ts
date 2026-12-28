import {
  createParamDecorator,
  type DynamicModule,
  type ExecutionContext,
  type ModuleMetadata,
  type NestInterceptor,
  type Type,
} from '@nestjs/common';
import {
  AnyFilesInterceptor,
  FileInterceptor,
  MulterModule,
} from '@nestjs/platform-express';
import type { Request } from 'express';
import { memoryStorage } from 'multer';
import type { UploadedMemoryFile as UploadedMemoryFilePart } from '../../uploaded-file';

/** A part held in memory; the `@UploadedMemoryFile()` decorator below yields it. */
export type UploadedMemoryFile = UploadedMemoryFilePart;

/** The only upload limits a domain configures. Everything else is the adapter's concern. */
export interface MemoryUploadLimits {
  fileSize?: number;
  fieldSize?: number;
  files?: number;
}

export interface MemoryUploadModuleAsyncOptions {
  imports?: NonNullable<ModuleMetadata['imports']>;
  inject?: unknown[];
  useFactory: (
    ...args: never[]
  ) => MemoryUploadLimits | Promise<MemoryUploadLimits>;
}

/**
 * Registers the memory-staged multipart configuration the interceptors below
 * read. It wraps `MulterModule.registerAsync`, so NestJS's own interceptors
 * keep every guarantee they add on top of multer: default limits
 * (`fieldNestingDepth` 32, `fieldArrayIndexLimit` 1000, `parts` 1000),
 * prototype-poisoning rejection, error mapping and cleanup after a pipe
 * rejects the request.
 */
export class MemoryUploadModule {
  static registerAsync(options: MemoryUploadModuleAsyncOptions): DynamicModule {
    const useFactory = options.useFactory as (
      ...args: unknown[]
    ) => MemoryUploadLimits | Promise<MemoryUploadLimits>;
    return MulterModule.registerAsync({
      imports: options.imports,
      inject: options.inject as never[],
      useFactory: async (...args: unknown[]) => ({
        storage: memoryStorage(),
        limits: await useFactory(...args),
      }),
    });
  }
}

/** Interceptor for a route with any number of file parts; the original `AnyFilesInterceptor()` mixin. */
export const MemoryFilesUploadInterceptor = (): Type<NestInterceptor> =>
  AnyFilesInterceptor();

/** Interceptor for a route with one file part; the original `FileInterceptor(fieldName)` mixin. */
export const MemoryFileUploadInterceptor = (
  fieldName: string,
): Type<NestInterceptor> => FileInterceptor(fieldName);

interface MulterFilePart {
  fieldname: string;
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

const toUploadedMemoryFile = (
  part: MulterFilePart,
): UploadedMemoryFilePart => ({
  fieldName: part.fieldname,
  originalName: part.originalname,
  mimeType: part.mimetype,
  size: part.size,
  buffer: part.buffer,
});

/** The parts a memory interceptor parsed, or `undefined` when the request carried none. */
export const UploadedMemoryFiles = createParamDecorator(
  (
    _data: unknown,
    context: ExecutionContext,
  ): UploadedMemoryFilePart[] | undefined => {
    const files = context.switchToHttp().getRequest<Request>().files as
      MulterFilePart[] | undefined;
    return files?.map(toUploadedMemoryFile);
  },
);

/** The one part a single-file memory interceptor parsed, or `undefined` when absent. */
export const UploadedMemoryFile = createParamDecorator(
  (
    _data: unknown,
    context: ExecutionContext,
  ): UploadedMemoryFilePart | undefined => {
    const file = context.switchToHttp().getRequest<Request>().file as
      MulterFilePart | undefined;
    return file ? toUploadedMemoryFile(file) : undefined;
  },
);
