import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * A user following an upcoming movie, to be alerted on its release.
 */
export default class extends BaseSchema {
  protected tableName = 'movie_follows'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id').notNullable()

      // Deleting a user or a movie deletes its follows (needs PRAGMA
      // foreign_keys = ON on SQLite, see config/database.ts).
      table
        .integer('user_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('users')
        .onDelete('CASCADE')
      table
        .integer('movie_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('movies')
        .onDelete('CASCADE')

      // When the release alert was sent; NULL while it is still to send.
      table.timestamp('alert_sent_at').nullable()

      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()

      // A user follows a movie at most once, whatever the code does. The
      // index starts with user_id, so it also serves "the follows of a user".
      table.unique(['user_id', 'movie_id'])
      // "The followers of a movie", used by the release alert.
      table.index(['movie_id'])
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
