import { belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import { MovieFollowSchema } from '#database/schema'
import Movie from '#models/movie'
import User from '#models/user'

/**
 * A user following an upcoming movie. alertSentAt stays NULL until the
 * release alert is sent. The pair (userId, movieId) is unique in the
 * database, and the row goes away with its user or its movie (cascade).
 */
export default class MovieFollow extends MovieFollowSchema {
  @belongsTo(() => User)
  declare user: BelongsTo<typeof User>

  @belongsTo(() => Movie)
  declare movie: BelongsTo<typeof Movie>
}
