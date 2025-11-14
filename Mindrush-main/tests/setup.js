// Configurar entorno de test antes de que se carguen los módulos
process.env.NODE_ENV = 'test';

// Configurar variables de entorno mínimas para los tests
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-that-is-at-least-32-characters-long-for-testing';
process.env.DB_HOST = process.env.DB_HOST || 'localhost';
process.env.DB_USER = process.env.DB_USER || 'test';
process.env.DB_PASSWORD = process.env.DB_PASSWORD || 'test';
process.env.DB_NAME = process.env.DB_NAME || 'test_db';
process.env.DB_PORT = process.env.DB_PORT || '3306';

// Suprimir logs durante los tests
global.console = {
    ...console,
    log: jest.fn(),
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
};

