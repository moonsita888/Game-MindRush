// src/controllers/authController.improved.js
const Usuario = require('../models/Usuario');
const jwt = require('jsonwebtoken');
const Validator = require('../utils/validation');
const { Logger } = require('../utils/logger');
const {
    ValidationError,
    AuthenticationError,
    ConflictError,
    asyncHandler
} = require('../middleware/errorHandler');

const logger = new Logger();

class AuthController {
    // Registro de nuevo usuario
    static registro = asyncHandler(async (req, res) => {
        const { identificacion, nombres, apellidos, email, contrasena } = req.body;
        
        // Validar campos requeridos
        if (!identificacion || !nombres || !apellidos || !email || !contrasena) {
            throw new ValidationError('Todos los campos son requeridos');
        }
        
        // Validaciones específicas
        if (!Validator.validarEmail(email)) {
            throw new ValidationError('El formato del email no es válido');
        }
        
        if (!Validator.validarIdentificacion(identificacion)) {
            throw new ValidationError('La identificación no es válida (5-15 caracteres alfanuméricos)');
        }
        
        if (!Validator.validarNombre(nombres)) {
            throw new ValidationError('El nombre no es válido (solo letras y espacios)');
        }
        
        if (!Validator.validarNombre(apellidos)) {
            throw new ValidationError('El apellido no es válido (solo letras y espacios)');
        }
        
        if (!Validator.validarContrasena(contrasena)) {
            throw new ValidationError(
                'La contraseña debe tener al menos 8 caracteres, ' +
                'incluyendo mayúsculas, minúsculas y números'
            );
        }
        
        // Verificar si el email ya existe
        const emailExistente = await Usuario.buscarPorEmail(email.toLowerCase());
        if (emailExistente) {
            throw new ConflictError('El email ya está registrado');
        }
        
        // Verificar si la identificación ya existe
        const identificacionExistente = await Usuario.buscarPorIdentificacion(identificacion);
        if (identificacionExistente) {
            throw new ConflictError('La identificación ya está registrada');
        }
        
        // Sanitizar datos
        const datosLimpios = {
            identificacion: Validator.sanitizeString(identificacion, 15),
            nombres: Validator.sanitizeString(nombres, 100),
            apellidos: Validator.sanitizeString(apellidos, 100),
            email: email.toLowerCase().trim(),
            contrasena
        };
        
        // Crear el usuario
        const nuevoUsuario = await Usuario.crear(datosLimpios);
        
        // Log de auditoría
        logger.audit('USER_REGISTERED', nuevoUsuario.id, {
            email: nuevoUsuario.email,
            ip: req.ip
        });
        
        res.status(201).json({
            success: true,
            message: 'Usuario registrado exitosamente',
            data: nuevoUsuario
        });
    });
    
    // Login de usuario
    static login = asyncHandler(async (req, res) => {
        const { email, contrasena } = req.body;
        
        // Validar campos
        if (!email || !contrasena) {
            throw new ValidationError('Email y contraseña son requeridos');
        }
        
        if (!Validator.validarEmail(email)) {
            throw new ValidationError('El formato del email no es válido');
        }
        
        // Buscar usuario
        const usuario = await Usuario.buscarPorEmail(email.toLowerCase());
        if (!usuario) {
            throw new AuthenticationError('Email o contraseña incorrectos');
        }
        
        // Verificar contraseña
        const contrasenaValida = await Usuario.verificarContrasena(
            contrasena,
            usuario.contrasena
        );
        
        if (!contrasenaValida) {
            // Log de intento fallido
            logger.warn('Failed login attempt', {
                email,
                ip: req.ip,
                userAgent: req.get('user-agent')
            });
            
            throw new AuthenticationError('Email o contraseña incorrectos');
        }
        
        // Generar token JWT
        const token = jwt.sign(
            {
                id: usuario.id,
                email: usuario.email,
                nombres: usuario.nombres
            },
            process.env.JWT_SECRET,
            { expiresIn: '24h' }
        );
        
        // Obtener estadísticas del usuario
        const estadisticas = await Usuario.obtenerEstadisticas(usuario.id);
        
        // Log de auditoría
        logger.audit('USER_LOGIN', usuario.id, {
            email: usuario.email,
            ip: req.ip
        });
        
        res.json({
            success: true,
            message: 'Login exitoso',
            data: {
                token,
                usuario: {
                    id: usuario.id,
                    identificacion: usuario.identificacion,
                    nombres: usuario.nombres,
                    apellidos: usuario.apellidos,
                    email: usuario.email
                },
                estadisticas: estadisticas || {
                    total_partidas: 0,
                    mejor_puntuacion: 0,
                    puntuacion_promedio: 0,
                    total_correctas: 0
                }
            }
        });
    });
    
    // Obtener perfil del usuario autenticado
    static perfil = asyncHandler(async (req, res) => {
        const usuario = await Usuario.buscarPorId(req.usuario.id);
        
        if (!usuario) {
            throw new NotFoundError('Usuario');
        }
        
        const estadisticas = await Usuario.obtenerEstadisticas(usuario.id);
        
        res.json({
            success: true,
            data: {
                usuario,
                estadisticas
            }
        });
    });
    
    // Cambiar contraseña
    static cambiarContrasena = asyncHandler(async (req, res) => {
        const { contrasenaActual, contrasenaNueva } = req.body;
        const usuarioId = req.usuario.id;
        
        if (!contrasenaActual || !contrasenaNueva) {
            throw new ValidationError('Se requiere contraseña actual y nueva');
        }
        
        if (!Validator.validarContrasena(contrasenaNueva)) {
            throw new ValidationError(
                'La contraseña debe tener al menos 8 caracteres, ' +
                'incluyendo mayúsculas, minúsculas y números'
            );
        }
        
        const usuario = await Usuario.buscarPorId(usuarioId);
        if (!usuario) {
            throw new NotFoundError('Usuario');
        }
        
        const contrasenaValida = await Usuario.verificarContrasena(
            contrasenaActual,
            usuario.contrasena
        );
        
        if (!contrasenaValida) {
            throw new AuthenticationError('Contraseña actual incorrecta');
        }
        
        await Usuario.actualizarContrasena(usuarioId, contrasenaNueva);
        
        logger.audit('PASSWORD_CHANGED', usuarioId, {
            ip: req.ip
        });
        
        res.json({
            success: true,
            message: 'Contraseña actualizada exitosamente'
        });
    });
}

module.exports = AuthController;