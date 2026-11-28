import { NestFactory } from '@nestjs/core';
import { ValidationPipe, UnprocessableEntityException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { validationDetails } from './common/validation.js';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';
import { TransformInterceptor } from './common/interceptors/transform.interceptor.js';
import { fromNodeHeaders } from 'better-auth/node';
import { AUTH_COOKIE, AuthService } from './auth/auth.service.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  const configService = app.get(ConfigService);
  app.enableShutdownHooks();
  if (configService.get('NODE_ENV') === 'production')
    app.getHttpAdapter().getInstance().set('trust proxy', configService.get<number>('TRUST_PROXY_HOPS', 1));
  const frontendUrl = configService.get<string>('FRONTEND_URL', 'http://localhost:5173');
  app.enableCors({ origin: frontendUrl, credentials: true });
  app.use(
    (
      req: import('express').Request,
      res: import('express').Response,
      next: import('express').NextFunction,
    ) => {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (
        !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
        req.headers.origin &&
        req.headers.origin !== frontendUrl &&
        req.headers.origin !== `${req.protocol}://${req.get('host')}`
      ) {
        res.status(403).json({
          statusCode: 403,
          error: 'FORBIDDEN',
          message: 'Asal permintaan tidak diizinkan.',
        });
        return;
      }
      next();
    },
  );

  // Global API prefix
  app.setGlobalPrefix('api/v1');

  // Global validation pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      errorHttpStatusCode: 422,
      exceptionFactory: (errors) =>
        new UnprocessableEntityException({
          message: 'Input tidak valid.',
          details: validationDetails(errors),
        }),
    }),
  );

  // Global exception filter
  app.useGlobalFilters(new HttpExceptionFilter());

  // Global transform interceptor
  app.useGlobalInterceptors(new TransformInterceptor());

  const auth = app.get(AuthService);
  app.use(
    '/api/v1',
    async (req: import('express').Request, _res: import('express').Response, next: import('express').NextFunction) => {
      if (req.headers.cookie) {
        const access = await auth.getSession(fromNodeHeaders(req.headers));
        req.authUser = access?.user;
        req.csrfToken = access?.csrfToken;
        req.authExpiresAt = access?.expiresAt;
      }
      next();
    },
  );

  // Swagger documentation
  if (configService.get<string>('NODE_ENV') !== 'production') {
    const config = new DocumentBuilder()
      .setTitle('Lapor YA! API')
      .setDescription('Lapor YA! Helpdesk REST API Documentation')
      .setVersion('1.0')
      .addCookieAuth(AUTH_COOKIE)
      .build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document);
  }

  const port = configService.get<number>('PORT', 3000);
  await app.listen(port);

  console.log(`Application is running on: http://localhost:${port}/api/v1`);
  console.log(`Swagger docs available at: http://localhost:${port}/api/docs`);
}

bootstrap();
