// =====================================================
// COLECCIÓN 1: ciclovias
// =====================================================
db.createCollection("ciclovias", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["nombre"],
      properties: {
        nombre: { bsonType: "string" },
        descripcion: { bsonType: "string" },
        fecha_alta: { bsonType: "date" },
        activa: { bsonType: "bool" },
        tramos: {
          bsonType: "array",
          items: {
            bsonType: "object",
            properties: {
              tramo_id: { bsonType: "objectId" },
              nombre: { bsonType: "string" },
              ubicacion_inicio: {
                bsonType: "object",
                required: ["type", "coordinates"],
                properties: {
                  type: { enum: ["Point"] },
                  coordinates: { bsonType: "array" } // [longitud, latitud]
                }
              },
              ubicacion_fin: {
                bsonType: "object",
                required: ["type", "coordinates"],
                properties: {
                  type: { enum: ["Point"] },
                  coordinates: { bsonType: "array" }
                }
              },
              longitud_m: { bsonType: "double" },
              sentido: { bsonType: "string" },
              activo: { bsonType: "bool" },
              colonias_asociadas: {
                bsonType: "array",
                items: {
                  bsonType: "object",
                  properties: {
                    nombre_colonia: { bsonType: "string" },
                    codigo_postal: { bsonType: "string" },
                    municipio: { bsonType: "string" },
                    clave_inegi: { bsonType: "string" },
                    es_principal: { bsonType: "bool" }
                  }
                }
              }
            }
          }
        }
      }
    }
  }
});

// =====================================================
// COLECCIÓN 2: rutas
// =====================================================
db.createCollection("rutas", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["nombre", "creada_por"],
      properties: {
        creada_por: { bsonType: ["int", "long"] }, // Referencia a usuario.usuario_id en PostgreSQL
        nombre: { bsonType: "string" },
        descripcion: { bsonType: "string" },
        ubicacion_inicio: {
          bsonType: "object",
          required: ["type", "coordinates"],
          properties: {
            type: { enum: ["Point"] },
            coordinates: { bsonType: "array" }
          }
        },
        ubicacion_fin: {
          bsonType: "object",
          required: ["type", "coordinates"],
          properties: {
            type: { enum: ["Point"] },
            coordinates: { bsonType: "array" }
          }
        },
        distancia_m: { bsonType: "double" },
        duracion_estimada_min: { bsonType: "int" },
        dificultad: { enum: ["facil", "media", "dificil"] },
        publica: { bsonType: "bool" },
        activa: { bsonType: "bool" },
        creada_en: { bsonType: "date" },
        tramos_secuencia: {
          bsonType: "array",
          items: {
            bsonType: "object",
            properties: {
              tramo_id: { bsonType: "objectId" },
              orden: { bsonType: "int" }
            }
          }
        },
        puntos_interes_secuencia: {
          bsonType: "array",
          items: {
            bsonType: "object",
            properties: {
              punto_interes_id: { bsonType: "objectId" },
              orden: { bsonType: "int" }
            }
          }
        },
        calificaciones: {
          bsonType: "array",
          items: {
            bsonType: "object",
            properties: {
              usuario_id: { bsonType: ["int", "long"] }, // Referencia a usuario.usuario_id en PostgreSQL
              puntuacion: { bsonType: "int", minimum: 1, maximum: 5 },
              comentario: { bsonType: "string" },
              creada_en: { bsonType: "date" }
            }
          }
        }
      }
    }
  }
});

// =====================================================
// COLECCIÓN 3: recorridos
// =====================================================
db.createCollection("recorridos", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["usuario_id", "inicio", "estado"],
      properties: {
        usuario_id: { bsonType: ["int", "long"] },   // Referencia a usuario.usuario_id en PostgreSQL
        bicicleta_id: { bsonType: ["int", "long"] }, // Referencia a bicicleta.bicicleta_id en PostgreSQL
        ruta_id: { bsonType: "objectId" },
        inicio: { bsonType: "date" },
        fin: { bsonType: "date" },
        distancia_m: { bsonType: "double" },
        duracion_segundos: { bsonType: "int" },
        velocidad_promedio_kmh: { bsonType: "double" },
        velocidad_maxima_kmh: { bsonType: "double" },
        estado: { enum: ["en_progreso", "completado", "cancelado"] },
        puntos_gps: {
          bsonType: "array",
          items: {
            bsonType: "object",
            properties: {
              coordenadas: {
                bsonType: "object",
                required: ["type", "coordinates"],
                properties: {
                  type: { enum: ["Point"] },
                  coordinates: { bsonType: "array" }
                }
              },
              altitud_m: { bsonType: "double" },
              velocidad_kmh: { bsonType: "double" },
              registrado_en: { bsonType: "date" }
            }
          }
        }
      }
    }
  }
});

// =====================================================
// COLECCIÓN 4: incidencias
// =====================================================
db.createCollection("incidencias", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["usuario_id", "tipo", "descripcion"],
      properties: {
        usuario_id: { bsonType: ["int", "long"] }, // Referencia a usuario.usuario_id en PostgreSQL
        tramo_id: { bsonType: "objectId" },
        tipo: { enum: ["bache", "accidente", "obra", "bloqueo", "inseguridad", "inundacion", "semaforo", "otro"] },
        descripcion: { bsonType: "string" },
        ubicacion: {
          bsonType: "object",
          required: ["type", "coordinates"],
          properties: {
            type: { enum: ["Point"] },
            coordinates: { bsonType: "array" }
          }
        },
        nivel: { enum: ["baja", "media", "alta", "critica"] },
        estado: { enum: ["reportada", "en_revision", "resuelta", "descartada"] },
        reportada_en: { bsonType: "date" },
        resuelta_en: { bsonType: ["date", "null"] },
        historial_estados: {
          bsonType: "array",
          items: {
            bsonType: "object",
            properties: {
              cambiado_por: { bsonType: ["int", "long"] }, // Referencia a usuario.usuario_id (admin) en PostgreSQL
              estado_anterior: { bsonType: "string" },
              estado_nuevo: { bsonType: "string" },
              comentario: { bsonType: "string" },
              cambiado_en: { bsonType: "date" }
            }
          }
        }
      }
    }
  }
});

// =====================================================
// COLECCIÓN 5: suscripciones
// =====================================================
db.createCollection("suscripciones", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["usuario_id", "estado"],
      properties: {
        usuario_id: { bsonType: ["int", "long"] }, // Referencia a usuario.usuario_id en PostgreSQL
        plan: {
          bsonType: "object",
          properties: {
            plan_id: { bsonType: ["int", "long"] }, // Referencia a plan_suscripcion.plan_id en PostgreSQL
            nombre: { bsonType: "string" },
            precio_mensual: { bsonType: "double" },
            duracion_dias: { bsonType: "int" },
            rutas_personalizadas: { bsonType: "bool" },
            historial_avanzado: { bsonType: "bool" },
            soporte_prioritario: { bsonType: "bool" }
          }
        },
        fecha_inicio: { bsonType: "date" },
        fecha_fin: { bsonType: "date" },
        estado: { enum: ["activa", "cancelada", "vencida", "pendiente"] },
        renovacion_automatica: { bsonType: "bool" },
        historial_pagos: {
          bsonType: "array",
          items: {
            bsonType: "object",
            properties: {
              metodo_pago_id: { bsonType: ["int", "long"] }, // Referencia a metodo_pago.metodo_pago_id en PostgreSQL
              metodo_pago_token: { bsonType: "string" },
              monto: { bsonType: "double" },
              fecha_pago: { bsonType: "date" },
              estado: { enum: ["pendiente", "pagado", "rechazado", "reembolsado"] },
              referencia: { bsonType: "string" }
            }
          }
        }
      }
    }
  }
});

// =====================================================
// COLECCIÓN 6: puntos_interes
// =====================================================
db.createCollection("puntos_interes", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["nombre", "tipo"],
      properties: {
        nombre: { bsonType: "string" },
        tipo: { enum: ["taller", "estacion_bicicletas", "estacionamiento", "tienda", "agua", "hospital", "parque", "otro"] },
        descripcion: { bsonType: "string" },
        ubicacion: {
          bsonType: "object",
          required: ["type", "coordinates"],
          properties: {
            type: { enum: ["Point"] },
            coordinates: { bsonType: "array" }
          }
        },
        direccion: { bsonType: "string" },
        activo: { bsonType: "bool" },
        detalles_estacion: {
          bsonType: "object",
          properties: {
            capacidad: { bsonType: "int" },
            bicicletas_disponibles: { bsonType: "int" },
            espacios_disponibles: { bsonType: "int" },
            horario_apertura: { bsonType: "string" },
            horario_cierre: { bsonType: "string" },
            estado: { enum: ["activa", "inactiva", "mantenimiento"] },
            actualizada_en: { bsonType: "date" }
          }
        }
      }
    }
  }
});

// =====================================================
// COLECCIÓN 7: notificaciones
// =====================================================
db.createCollection("notificaciones", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["usuario_id", "tipo", "titulo", "mensaje"],
      properties: {
        usuario_id: { bsonType: ["int", "long"] }, // Referencia a usuario.usuario_id en PostgreSQL
        referencia_origen_id: { bsonType: "objectId" },
        tipo: { enum: ["incidencia", "ruta", "pago", "suscripcion", "sistema"] },
        titulo: { bsonType: "string" },
        mensaje: { bsonType: "string" },
        leida: { bsonType: "bool" },
        creada_en: { bsonType: "date" },
        leida_en: { bsonType: ["date", "null"] }
      }
    }
  }
});

// =====================================================
// COLECCIÓN 8: administracion
// =====================================================
db.createCollection("administracion", {});

// =====================================================
// ÍNDICES PARA OPTIMIZAR EL RENDIMIENTO Y BÚSQUEDAS
// =====================================================

// 1. Índices Geoespaciales (2dsphere)
db.ciclovias.createIndex({ "tramos.ubicacion_inicio": "2dsphere" });
db.rutas.createIndex({ "ubicacion_inicio": "2dsphere" });
db.recorridos.createIndex({ "puntos_gps.coordenadas": "2dsphere" });
db.incidencias.createIndex({ "ubicacion": "2dsphere" });
db.puntos_interes.createIndex({ "ubicacion": "2dsphere" });

// 2. Índices Compuestos y de Filtrado Rápido
db.rutas.createIndex({ "creada_por": 1 });
db.recorridos.createIndex({ "usuario_id": 1, "estado": 1 });
db.incidencias.createIndex({ "estado": 1 });
db.suscripciones.createIndex({ "usuario_id": 1, "estado": 1 });
db.notificaciones.createIndex({ "usuario_id": 1, "leida": 1 });

print("✅ Validadores (schemas) e índices creados con éxito (sin colección usuarios).");
