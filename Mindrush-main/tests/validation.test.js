//tests/validation.test.js
const Validator = require('../src/utils/validation');

describe('Validator Tests', () => {
    describe('validarEmail', () => {
        test('debe aceptar emails válidos', () => {
            expect(Validator.validarEmail('test@example.com')).toBe(true);
            expect(Validator.validarEmail('usuario.nombre@dominio.com.co')).toBe(true);
        });

        test('debe rechazar emails inválidos', () => {
            expect(Validator.validarEmail('invalid')).toBe(false);
            expect(Validator.validarEmail('test@')).toBe(false);
            expect(Validator.validarEmail('@example.com')).toBe(false);
            expect(Validator.validarEmail('')).toBe(false);
            expect(Validator.validarEmail(null)).toBe(false);
        });

        test('debe rechazar emails muy largos', () => {
            const longEmail = 'a'.repeat(100) + '@example.com';
            expect(Validator.validarEmail(longEmail)).toBe(false);
        });
    });

    describe('validarContrasena', () => {
        test('debe aceptar contraseñas válidas', () => {
            expect(Validator.validarContrasena('Password123')).toBe(true);
            expect(Validator.validarContrasena('MyP@ssw0rd')).toBe(true);
        });

        test('debe rechazar contraseñas débiles', () => {
            expect(Validator.validarContrasena('short')).toBe(false);
            expect(Validator.validarContrasena('alllowercase')).toBe(false);
            expect(Validator.validarContrasena('ALLUPPERCASE')).toBe(false);
            expect(Validator.validarContrasena('NoNumbers')).toBe(false);
        });
    });

    describe('validarIdentificacion', () => {
        test('debe aceptar identificaciones válidas', () => {
            expect(Validator.validarIdentificacion('12345678')).toBe(true);
            expect(Validator.validarIdentificacion('ABC-123')).toBe(true);
        });

        test('debe rechazar identificaciones inválidas', () => {
            expect(Validator.validarIdentificacion('123')).toBe(false); // muy corta
            expect(Validator.validarIdentificacion('1234567890123456')).toBe(false); // muy larga
            expect(Validator.validarIdentificacion('ABC@123')).toBe(false); // caracteres especiales
        });
    });

    describe('sanitizeString', () => {
        test('debe eliminar espacios y limitar longitud', () => {
            expect(Validator.sanitizeString('  texto  ', 10)).toBe('texto');
            expect(Validator.sanitizeString('a'.repeat(300), 100).length).toBe(100);
        });

        test('debe escapar HTML', () => {
            const malicious = '<script>alert("xss")</script>';
            const sanitized = Validator.sanitizeString(malicious);
            expect(sanitized).not.toContain('<script>');
        });
    });

    describe('validarPuntuacion', () => {
        test('debe aceptar puntuaciones válidas', () => {
            expect(Validator.validarPuntuacion(0)).toBe(true);
            expect(Validator.validarPuntuacion(1000)).toBe(true);
            expect(Validator.validarPuntuacion('500')).toBe(true);
        });

        test('debe rechazar puntuaciones inválidas', () => {
            expect(Validator.validarPuntuacion(-1)).toBe(false);
            expect(Validator.validarPuntuacion(100001)).toBe(false);
            expect(Validator.validarPuntuacion('abc')).toBe(false);
        });
    });
});

// tests/auth.test.js
const request = require('supertest');
const bcrypt = require('bcrypt');

// Mockear la base de datos antes de cargar otros módulos
const mockExecute = jest.fn();
const mockPool = {
    getConnection: jest.fn(() => Promise.resolve({
        release: jest.fn()
    })),
    query: jest.fn(),
    execute: mockExecute,
    end: jest.fn(() => Promise.resolve())
};

jest.mock('../src/config/database', () => ({
    pool: mockPool,
    testConnection: jest.fn(() => Promise.resolve(true))
}));

// Cargar módulos después del mock
const { pool } = require('../src/config/database');
const app = require('../server');

describe('Auth Endpoints', () => {
    // Datos de prueba
    let testUserId = 1;
    let testUsers = new Map(); // Simular base de datos en memoria
    
    beforeEach(() => {
        // Limpiar usuarios de prueba
        testUsers.clear();
        testUserId = 1;
        jest.clearAllMocks();
        
        // Configurar mock del pool.execute para simular consultas
        mockExecute.mockImplementation(async (query, params) => {
            // INSERT - Crear usuario
            if (query.includes('INSERT INTO usuario')) {
                const [identificacion, nombres, apellidos, email, contrasenaHash] = params;
                
                // Verificar si el email ya existe
                const existingUser = Array.from(testUsers.values()).find(u => u.email === email.toLowerCase());
                if (existingUser) {
                    const error = new Error('Duplicate entry');
                    error.code = 'ER_DUP_ENTRY';
                    throw error;
                }
                
                // Verificar si la identificación ya existe
                const existingId = Array.from(testUsers.values()).find(u => u.identificacion === identificacion);
                if (existingId) {
                    const error = new Error('Duplicate entry');
                    error.code = 'ER_DUP_ENTRY';
                    throw error;
                }
                
                const newUser = {
                    id: testUserId++,
                    identificacion,
                    nombres,
                    apellidos,
                    email: email.toLowerCase(),
                    contrasena: contrasenaHash,
                    fecha_registro: new Date()
                };
                testUsers.set(newUser.id, newUser);
                
                // Devolver el formato que mysql2 devuelve: [result, fields]
                // Para INSERT, result es un objeto con insertId, affectedRows, etc.
                return [{ insertId: newUser.id, affectedRows: 1 }, []];
            }
            
            // SELECT - Buscar por email
            if (query.includes('SELECT * FROM usuario WHERE email')) {
                const email = params[0];
                const user = Array.from(testUsers.values()).find(u => u.email === email.toLowerCase());
                // Para SELECT, mysql2 devuelve [rows, fields] donde rows es un array
                return user ? [[user], []] : [[], []];
            }
            
            // SELECT - Buscar por identificación
            if (query.includes('SELECT * FROM usuario WHERE identificacion')) {
                const identificacion = params[0];
                const user = Array.from(testUsers.values()).find(u => u.identificacion === identificacion);
                return user ? [[user], []] : [[], []];
            }
            
            // SELECT - Buscar por ID
            if (query.includes('SELECT id, identificacion') && query.includes('WHERE id')) {
                const id = params[0];
                const user = testUsers.get(id);
                if (user) {
                    const { contrasena, ...userWithoutPassword } = user;
                    return [[userWithoutPassword], []];
                }
                return [[], []];
            }
            
            return [[], []];
        });
    });

    // Cerrar conexiones después de todos los tests
    afterAll(async () => {
        if (pool && pool.end) {
            await pool.end();
        }
        // Dar tiempo para que las conexiones se cierren
        await new Promise(resolve => setTimeout(resolve, 100));
    });
    describe('POST /api/auth/registro', () => {
        test('debe crear un nuevo usuario con datos válidos', async () => {
            const response = await request(app)
                .post('/api/auth/registro')
                .send({
                    identificacion: '12345678',
                    nombres: 'Test',
                    apellidos: 'Usuario',
                    email: `test${Date.now()}@example.com`,
                    contrasena: 'Password123'
                });
            
            expect(response.status).toBe(201);
            expect(response.body.success).toBe(true);
            expect(response.body.data).toHaveProperty('id');
        });

        test('debe rechazar registro con email duplicado', async () => {
            const email = `duplicate${Date.now()}@example.com`;
            
            // Primer registro
            await request(app)
                .post('/api/auth/registro')
                .send({
                    identificacion: '12345678',
                    nombres: 'Test',
                    apellidos: 'Usuario',
                    email,
                    contrasena: 'Password123'
                });
            
            // Segundo registro (debe fallar)
            const response = await request(app)
                .post('/api/auth/registro')
                .send({
                    identificacion: '87654321',
                    nombres: 'Test2',
                    apellidos: 'Usuario2',
                    email,
                    contrasena: 'Password123'
                });
            
            expect(response.status).toBe(409);
            expect(response.body.success).toBe(false);
        });

        test('debe rechazar contraseña débil', async () => {
            const response = await request(app)
                .post('/api/auth/registro')
                .send({
                    identificacion: '12345678',
                    nombres: 'Test',
                    apellidos: 'Usuario',
                    email: `test${Date.now()}@example.com`,
                    contrasena: 'weak'
                });
            
            expect(response.status).toBe(400);
            expect(response.body.success).toBe(false);
        });
    });

    describe('POST /api/auth/login', () => {
        test('debe permitir login con credenciales correctas', async () => {
            // Primero registrar un usuario
            const email = `login${Date.now()}@example.com`;
            const password = 'Password123';
            
            await request(app)
                .post('/api/auth/registro')
                .send({
                    identificacion: '12345678',
                    nombres: 'Test',
                    apellidos: 'Usuario',
                    email,
                    contrasena: password
                });
            
            // Luego intentar login
            const response = await request(app)
                .post('/api/auth/login')
                .send({ email, contrasena: password });
            
            expect(response.status).toBe(200);
            expect(response.body.success).toBe(true);
            expect(response.body.data).toHaveProperty('token');
        });

        test('debe rechazar credenciales incorrectas', async () => {
            const response = await request(app)
                .post('/api/auth/login')
                .send({
                    email: 'noexiste@example.com',
                    contrasena: 'WrongPassword123'
                });
            
            expect(response.status).toBe(401);
            expect(response.body.success).toBe(false);
        });
    });
});