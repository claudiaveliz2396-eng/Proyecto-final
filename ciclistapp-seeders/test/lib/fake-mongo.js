'use strict';

// MongoDB en memoria con la superficie que usa src/mongo.js. Lo importante: aplica los
// validadores del DDL real al escribir, igual que MongoDB (rechaza documentos inválidos).
const { validateDoc } = require('./schema');

class FakeDb {
  constructor(validators, collections = Object.keys(validators)) {
    this.validators = validators;
    this.data = new Map(collections.map((c) => [c, new Map()]));
  }

  listCollections() {
    return { toArray: async () => [...this.data.keys()].map((name) => ({ name })) };
  }

  collection(name) {
    const docs = this.data.get(name);
    const validator = this.validators[name];
    return {
      bulkWrite: async (ops) => {
        for (const { replaceOne: { replacement: doc } } of ops) {
          const errs = validator ? validateDoc(validator, doc) : [];
          if (errs.length) {
            const err = new Error('bulk write error');
            err.writeErrors = [{ errmsg: `Document failed validation: ${errs[0]}` }];
            throw err;
          }
          docs.set(String(doc._id), doc);
        }
      },
      deleteMany: async ({ _id: { $in } }) => {
        let deletedCount = 0;
        for (const id of $in) deletedCount += docs.delete(String(id)) ? 1 : 0;
        return { deletedCount };
      },
      find: () => ({ toArray: async () => [...docs.values()] }),
      insertOne: async (doc) => {
        const errs = validator ? validateDoc(validator, doc) : [];
        if (errs.length) throw new Error(`Document failed validation: ${errs[0]}`);
        docs.set(String(doc._id), doc);
      },
    };
  }

  count(name) {
    return this.data.get(name).size;
  }
}

module.exports = { FakeDb };
