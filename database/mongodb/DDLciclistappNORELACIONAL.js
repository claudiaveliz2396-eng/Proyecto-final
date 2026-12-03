// =====================================================
// CICLISTAPP - ESQUEMA NO RELACIONAL (MONGODB)
// Fuente de verdad para: ciclovias, rutas, recorridos GPS,
// incidencias, puntos_interes, notificaciones y rutas_favoritas.
// Los IDs de PostgreSQL son referencias lógicas. El código que escribe
// los documentos debe comprobar que la fila exista en PostgreSQL.
// =====================================================

const db = db.getSiblingDB("ciclistapp");

// -----------------------------------------------------
// 1. CICLOVIAS (ciclovia, tramo_ciclovia, tramo_colonia, colonia, municipio)
// -----------------------------------------------------
db.createCollection("ciclovias", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["nombre", "activa"],
      properties: {
        nombre: { bsonType: "string", minLength: 2 },
        descripcion: { bsonType: ["string", "null"] },
        fecha_alta: { bsonType: "date" },
        activa: { bsonType: "bool" },
        tramos: {
          bsonType: "array",
          items: {
            bsonType: "object",
            required: ["tramo_id", "nombre", "ubicacion_inicio", "ubicacion_fin", "longitud_m", "activo"],
            properties: {
              tramo_id: { bsonType: "objectId" },
              nombre: { bsonType: "string" },
              ubicacion_inicio: {
                bsonType: "object",
                required: ["type", "coordinates"],
                properties: {
                  type: { enum: ["Point"] },
                  coordinates: {
                    bsonType: "array",
                    minItems: 2,
                    maxItems: 2,
                    items: { bsonType: ["double", "int"] } // [longitud, latitud]
                  }
                }
              },
              ubicacion_fin: {
                bsonType: "object",
                required: ["type", "coordinates"],
                properties: {
                  type: { enum: ["Point"] },
                  coordinates: {
                    bsonType: "array",
                    minItems: 2,
                    maxItems: 2,
                    items: { bsonType: ["double", "int"] }
                  }
                }
              },
              longitud_m: { bsonType: ["double", "int"], minimum: 0.01 },
              sentido: { bsonType: ["string", "null"] },
              activo: { bsonType: "bool" },
              colonias_asociadas: {
                bsonType: "array",
                items: {
                  bsonType: "object",
                  required: ["nombre_colonia", "municipio", "es_principal"],
                  properties: {
                    nombre_colonia: { bsonType: "string" },
                    codigo_postal: { bsonType: ["string", "null"] },
                    municipio: { bsonType: "string" },
                    clave_inegi: { bsonType: ["string", "null"] },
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

// -----------------------------------------------------
// 2. RUTAS (ruta, ruta_tramo, ruta_punto_interes, calificacion_ruta)
// -----------------------------------------------------
db.createCollection("rutas", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["creada_por", "nombre", "ubicacion_inicio", "ubicacion_fin", "distancia_m", "dificultad", "publica", "activa"],
      properties: {
        creada_por: { bsonType: ["int", "long"] }, // usuario.usuario_id en PostgreSQL
        nombre: { bsonType: "string", minLength: 2 },
        descripcion: { bsonType: ["string", "null"] },
        ubicacion_inicio: {
          bsonType: "object",
          required: ["type", "coordinates"],
          properties: {
            type: { enum: ["Point"] },
            coordinates: {
              bsonType: "array",
              minItems: 2,
              maxItems: 2,
              items: { bsonType: ["double", "int"] }
            }
          }
        },
        ubicacion_fin: {
          bsonType: "object",
          required: ["type", "coordinates"],
          properties: {
            type: { enum: ["Point"] },
            coordinates: {
              bsonType: "array",
              minItems: 2,
              maxItems: 2,
              items: { bsonType: ["double", "int"] }
            }
          }
        },
        distancia_m: { bsonType: ["double", "int"], minimum: 0.01 },
        duracion_estimada_min: { bsonType: ["int", "long", "null"], minimum: 1 },
        dificultad: { enum: ["facil", "media", "dificil"] },
        publica: { bsonType: "bool" },
        activa: { bsonType: "bool" },
        creada_en: { bsonType: "date" },
        tramos_secuencia: {
          bsonType: "array",
          items: {
            bsonType: "object",
            required: ["tramo_id", "orden"],
            properties: {
              tramo_id: { bsonType: "objectId" },
              orden: { bsonType: "int", minimum: 1 }
            }
          }
        },
        puntos_interes_secuencia: {
          bsonType: "array",
          items: {
            bsonType: "object",
            required: ["punto_interes_id"],
            properties: {
              punto_interes_id: { bsonType: "objectId" },
              orden: { bsonType: ["int", "null"], minimum: 1 }
            }
          }
        },
        calificaciones: {
          bsonType: "array",
          items: {
            bsonType: "object",
            required: ["usuario_id", "puntuacion", "creada_en"],
            properties: {
              usuario_id: { bsonType: ["int", "long"] },
              puntuacion: { bsonType: "int", minimum: 1, maximum: 5 },
              comentario: { bsonType: ["string", "null"] },
              creada_en: { bsonType: "date" }
            }
          }
        }
      }
    }
  }
});

// -----------------------------------------------------
// 3. RECORRIDOS (recorrido, recorrido_punto)
// -----------------------------------------------------
db.createCollection("recorridos", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["usuario_id", "inicio", "estado"],
      properties: {
        usuario_id: { bsonType: ["int", "long"] },   // usuario.usuario_id en PostgreSQL
        bicicleta_id: { bsonType: ["int", "long", "null"] }, // bicicleta.bicicleta_id en PostgreSQL
        ruta_id: { bsonType: ["objectId", "null"] }, // rutas._id en MongoDB
        inicio: { bsonType: "date" },
        fin: { bsonType: ["date", "null"] },
        distancia_m: { bsonType: ["double", "int", "null"], minimum: 0 },
        duracion_segundos: { bsonType: ["int", "long", "null"], minimum: 0 },
        velocidad_promedio_kmh: { bsonType: ["double", "int", "null"], minimum: 0 },
        velocidad_maxima_kmh: { bsonType: ["double", "int", "null"], minimum: 0 },
        estado: { enum: ["en_progreso", "completado", "cancelado"] },
        puntos_gps: {
          bsonType: "array",
          items: {
            bsonType: "object",
            required: ["coordenadas", "registrado_en"],
            properties: {
              coordenadas: {
                bsonType: "object",
                required: ["type", "coordinates"],
                properties: {
                  type: { enum: ["Point"] },
                  coordinates: {
                    bsonType: "array",
                    minItems: 2,
                    maxItems: 2,
                    items: { bsonType: ["double", "int"] }
                  }
                }
              },
              altitud_m: { bsonType: ["double", "int", "null"] },
              velocidad_kmh: { bsonType: ["double", "int", "null"], minimum: 0 },
              registrado_en: { bsonType: "date" }
            }
          }
        }
      }
    },
    // Un recorrido completado debe tener fin; si hay fin, no puede preceder al inicio.
    $expr: {
      $cond: [
        { $eq: [{ $ifNull: ["$fin", null] }, null] },
        { $ne: ["$estado", "completado"] },
        { $gte: ["$fin", "$inicio"] }
      ]
    }
  }
});

// -----------------------------------------------------
// 4. INCIDENCIAS (incidencia, historial_estado_incidencia)
// -----------------------------------------------------
db.createCollection("incidencias", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["usuario_id", "tipo", "descripcion", "nivel", "estado", "reportada_en"],
      properties: {
        usuario_id: { bsonType: ["int", "long"] }, // usuario.usuario_id en PostgreSQL
        tramo_id: { bsonType: ["objectId", "null"] },
        tipo: {
          enum: [
            "bache",
            "accidente",
            "obra",
            "bloqueo",
            "inseguridad",
            "inundacion",
            "semaforo",
            "otro"
          ]
        },
        descripcion: { bsonType: "string", minLength: 3 },
        ubicacion: {
          bsonType: ["object", "null"],
          required: ["type", "coordinates"],
          properties: {
            type: { enum: ["Point"] },
            coordinates: {
              bsonType: "array",
              minItems: 2,
              maxItems: 2,
              items: { bsonType: ["double", "int"] }
            }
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
            required: ["cambiado_por", "estado_nuevo", "cambiado_en"],
            properties: {
              cambiado_por: { bsonType: ["int", "long"] }, // usuario.usuario_id en PostgreSQL
              estado_anterior: {
                enum: ["reportada", "en_revision", "resuelta", "descartada", null]
              },
              estado_nuevo: {
                enum: ["reportada", "en_revision", "resuelta", "descartada"]
              },
              comentario: { bsonType: ["string", "null"] },
              cambiado_en: { bsonType: "date" }
            }
          }
        }
      }
    },
    // Una incidencia resuelta requiere fecha de resolución posterior o igual al reporte.
    $expr: {
      $cond: [
        { $eq: [{ $ifNull: ["$resuelta_en", null] }, null] },
        { $ne: ["$estado", "resuelta"] },
        { $gte: ["$resuelta_en", "$reportada_en"] }
      ]
    }
  }
});

// -----------------------------------------------------
// 5. PUNTOS_INTERES (punto_interes, estacion_bicicleta)
// -----------------------------------------------------
db.createCollection("puntos_interes", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["nombre", "tipo", "ubicacion", "activo"],
      properties: {
        nombre: { bsonType: "string", minLength: 2 },
        tipo: {
          enum: [
            "taller",
            "estacion_bicicletas",
            "estacionamiento",
            "tienda",
            "agua",
            "hospital",
            "parque",
            "otro"
          ]
        },
        descripcion: { bsonType: ["string", "null"] },
        ubicacion: {
          bsonType: "object",
          required: ["type", "coordinates"],
          properties: {
            type: { enum: ["Point"] },
            coordinates: {
              bsonType: "array",
              minItems: 2,
              maxItems: 2,
              items: { bsonType: ["double", "int"] }
            }
          }
        },
        direccion: { bsonType: ["string", "null"] },
        activo: { bsonType: "bool" },
        detalles_estacion: {
          bsonType: ["object", "null"],
          properties: {
            capacidad: { bsonType: "int", minimum: 1 },
            bicicletas_disponibles: { bsonType: "int", minimum: 0 },
            espacios_disponibles: { bsonType: "int", minimum: 0 },
            horario_apertura: { bsonType: ["string", "null"] },
            horario_cierre: { bsonType: ["string", "null"] },
            estado: { enum: ["activa", "inactiva", "mantenimiento"] },
            actualizada_en: { bsonType: "date" }
          }
        }
      }
    }
  }
});

// -----------------------------------------------------
// 6. NOTIFICACIONES (notificacion)
// -----------------------------------------------------
db.createCollection("notificaciones", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["usuario_id", "tipo", "titulo", "mensaje", "leida", "creada_en"],
      properties: {
        usuario_id: { bsonType: ["int", "long"] }, // usuario.usuario_id en PostgreSQL
        referencia_mongo_id: { bsonType: ["objectId", "null"] },
        referencia_sql_id: { bsonType: ["int", "long", "null"] }, // suscripcion_id o pago_id en PostgreSQL
        tipo: { enum: ["incidencia", "ruta", "pago", "suscripcion", "sistema"] },
        titulo: { bsonType: "string", minLength: 1 },
        mensaje: { bsonType: "string", minLength: 1 },
        leida: { bsonType: "bool" },
        creada_en: { bsonType: "date" },
        leida_en: { bsonType: ["date", "null"] }
      }
    },
    // La fecha de lectura solo corresponde a notificaciones leídas.
    $expr: {
      $cond: [
        "$leida",
        {
          $and: [
            { $ne: [{ $ifNull: ["$leida_en", null] }, null] },
            { $gte: ["$leida_en", "$creada_en"] }
          ]
        },
        { $eq: [{ $ifNull: ["$leida_en", null] }, null] }
      ]
    }
  }
});

// -----------------------------------------------------
// 7. RUTAS_FAVORITAS (ruta_favorita)
// -----------------------------------------------------
db.createCollection("rutas_favoritas", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["usuario_id", "ruta_id", "guardada_en"],
      properties: {
        usuario_id: { bsonType: ["int", "long"] },
        ruta_id: { bsonType: "objectId" },
        guardada_en: { bsonType: "date" }
      }
    }
  }
});

// =====================================================
// ÍNDICES PARA RENDIMIENTO Y BÚSQUEDAS GEOESPACIALES
// =====================================================
db.ciclovias.createIndex({ "tramos.ubicacion_inicio": "2dsphere" });
db.ciclovias.createIndex({ "activa": 1, "nombre": 1 });

db.rutas.createIndex({ "ubicacion_inicio": "2dsphere" });
db.rutas.createIndex({ "ubicacion_fin": "2dsphere" });
db.rutas.createIndex({ "creada_por": 1, "activa": 1 });
db.rutas.createIndex({ "publica": 1, "activa": 1, "dificultad": 1 });

db.recorridos.createIndex({ "usuario_id": 1, "inicio": -1 });
db.recorridos.createIndex({ "usuario_id": 1, "estado": 1 });
db.recorridos.createIndex({ "puntos_gps.coordenadas": "2dsphere" });

db.incidencias.createIndex({ "ubicacion": "2dsphere" });
db.incidencias.createIndex({ "estado": 1, "nivel": 1, "reportada_en": -1 });
db.incidencias.createIndex({ "usuario_id": 1 });

db.puntos_interes.createIndex({ "ubicacion": "2dsphere" });
db.puntos_interes.createIndex({ "tipo": 1, "activo": 1 });

db.notificaciones.createIndex({ "usuario_id": 1, "leida": 1, "creada_en": -1 });
db.rutas_favoritas.createIndex({ "usuario_id": 1, "ruta_id": 1 }, { unique: true });

print("Esquema MongoDB profesional creado correctamente.");
