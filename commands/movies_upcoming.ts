import { BaseCommand, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import ImportUpcomingMovies from '#jobs/import_upcoming_movies'
import upcomingImportService, { type UpcomingImportResult } from '#services/upcoming_import_service'

/**
 * Import the upcoming theatrical releases in France by hand.
 *
 * Thin wrapper: the immediate mode calls the import service, --queue only
 * dispatches the ImportUpcomingMovies job that the worker runs.
 */
export default class MoviesUpcoming extends BaseCommand {
  static commandName = 'movies:upcoming'
  static description =
    'Importe les prochaines sorties au cinéma en France depuis TMDB (immédiatement ou via la queue)'

  static help = [
    'Importe les prochaines sorties tout de suite et affiche les films ajoutés et mis à jour :',
    '  {{ binaryName }} movies:upcoming',
    'Met le job ImportUpcomingMovies en file, le worker le traite :',
    '  {{ binaryName }} movies:upcoming --queue',
  ]

  static options: CommandOptions = {
    startApp: true,
  }

  @flags.boolean({ description: 'Met le job en file au lieu d’importer tout de suite' })
  declare queue?: boolean

  async run() {
    return this.queue ? this.queueImport() : this.importNow()
  }

  private async importNow() {
    let result: UpcomingImportResult
    try {
      result = await upcomingImportService.import()
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      this.logger.error(
        `Échec de l’import des prochaines sorties : ${reason}. Rien n’a été modifié. ` +
          'Réessayez plus tard, ou utilisez --queue pour profiter des réessais automatiques.'
      )
      this.exitCode = 1
      return
    }

    const { added, updated, skipped } = result
    this.logger.success(
      `Prochaines sorties importées : ${added} film(s) ajouté(s), ` +
        `${updated} film(s) déjà en base mis à jour.`
    )
    if (skipped > 0) {
      this.logger.info(
        `${skipped} film(s) de la liste TMDB ignoré(s) : sortie déjà passée ou date inconnue.`
      )
    }
  }

  private async queueImport() {
    const { jobId } = await ImportUpcomingMovies.dispatch({}).run()
    this.logger.success(
      `Import des prochaines sorties mis en file (queue tmdb, job ${jobId}). ` +
        'Le worker va le traiter.'
    )
  }
}
