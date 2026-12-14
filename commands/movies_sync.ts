import { BaseCommand, args, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import Movie from '#models/movie'
import SyncMovie from '#jobs/sync_movie'
import SyncAllMovies from '#jobs/sync_all_movies'
import TmdbMovieNotFoundException from '#exceptions/tmdb_movie_not_found_exception'
import movieSyncService, { type MovieChange } from '#services/movie_sync_service'

/**
 * Longest value shown in a table cell (overviews mostly), ellipsis included.
 */
const MAX_CELL_LENGTH = 60

/**
 * Update movies from TMDB by hand.
 *
 * Thin wrapper: the immediate mode calls the sync service, the other modes
 * only dispatch the queue jobs that the worker runs.
 */
export default class MoviesSync extends BaseCommand {
  static commandName = 'movies:sync'
  static description =
    'Met à jour un film depuis TMDB (immédiatement ou via la queue), ou tout le catalogue avec --all'

  static help = [
    'Met à jour le film 42 tout de suite et affiche les changements :',
    '  {{ binaryName }} movies:sync 42',
    'Met le job SyncMovie en file, le worker le traite :',
    '  {{ binaryName }} movies:sync 42 --queue',
    'Met la mise à jour complète en file (SyncAllMovies) :',
    '  {{ binaryName }} movies:sync --all',
  ]

  static options: CommandOptions = {
    startApp: true,
  }

  @args.string({
    description: 'Id local du film (movies.id, pas l’id TMDB)',
    required: false,
  })
  declare movieId?: string

  @flags.boolean({
    description: 'Met le job en file au lieu de mettre à jour tout de suite (implicite avec --all)',
  })
  declare queue?: boolean

  @flags.boolean({ description: 'Met à jour tout le catalogue (toujours via la queue)' })
  declare all?: boolean

  async run() {
    if (this.all) {
      if (this.movieId !== undefined) {
        return this.fail('Indiquez soit un id de film, soit --all, pas les deux.')
      }
      return this.queueAll()
    }

    if (this.movieId === undefined) {
      return this.fail(
        'Indiquez l’id du film à mettre à jour (node ace movies:sync 42) ou --all pour tout le catalogue.'
      )
    }

    const id = parseMovieId(this.movieId)
    if (id === null) {
      return this.fail(`Id de film invalide : « ${this.movieId} ». Attendu : un entier positif.`)
    }

    const movie = await Movie.find(id)
    if (!movie) {
      return this.fail(`Film ${id} introuvable dans la base.`)
    }

    return this.queue ? this.queueOne(movie) : this.syncNow(movie)
  }

  /**
   * Immediate mode: sync in this process and print the changed columns.
   */
  private async syncNow(movie: Movie) {
    const label = movieLabel(movie)

    let changes: MovieChange[]
    try {
      changes = await movieSyncService.sync(movie)
    } catch (error) {
      if (error instanceof TmdbMovieNotFoundException) {
        return this.fail(
          `Film ${label} absent de TMDB (tmdb_id ${error.tmdbId}). Rien n’a été modifié.`
        )
      }
      const reason = error instanceof Error ? error.message : String(error)
      return this.fail(
        `Échec de la mise à jour du film ${label} : ${reason}. Rien n’a été modifié. ` +
          'Réessayez plus tard, ou utilisez --queue pour profiter des réessais automatiques.'
      )
    }

    if (changes.length === 0) {
      this.logger.success(`Film ${label} déjà à jour.`)
      return
    }

    // Label rebuilt after the sync: the title may be one of the changes.
    this.logger.success(
      `Film ${movieLabel(movie)} mis à jour : ${changes.length} colonne(s) modifiée(s).`
    )

    const table = this.ui.table()
    table.head(['Colonne', 'Avant', 'Après'])
    for (const change of changes) {
      table.row([change.column, formatValue(change.before), formatValue(change.after)])
    }
    table.render()
  }

  private async queueOne(movie: Movie) {
    const { jobId } = await SyncMovie.dispatch({ movieId: movie.id }).run()
    this.logger.success(
      `Film ${movieLabel(movie)} mis en file (queue tmdb, job ${jobId}). Le worker va le traiter.`
    )
  }

  private async queueAll() {
    if (this.queue) {
      this.logger.info(
        '--queue est implicite avec --all : la mise à jour complète passe toujours par la queue.'
      )
    }
    const { jobId } = await SyncAllMovies.dispatch({}).run()
    this.logger.success(
      `Mise à jour complète mise en file (queue tmdb, job ${jobId}). ` +
        'Le worker va créer un job SyncMovie par film.'
    )
  }

  private fail(message: string) {
    this.logger.error(message)
    this.exitCode = 1
  }
}

function parseMovieId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) {
    return null
  }
  const id = Number(raw)
  return Number.isSafeInteger(id) && id > 0 ? id : null
}

/**
 * "42 « Dune »": id and title, to follow "Film" or "du film".
 */
function movieLabel(movie: Movie): string {
  return `${movie.id} « ${movie.title} »`
}

/**
 * Cell text: "—" for empty values, whitespace collapsed so a multi-line
 * overview stays on one row, and long strings truncated with an ellipsis.
 */
function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '—'
  }
  const text = (typeof value === 'string' ? value : String(value)).replace(/\s+/g, ' ').trim()
  return text.length > MAX_CELL_LENGTH ? `${text.slice(0, MAX_CELL_LENGTH - 1).trimEnd()}…` : text
}
