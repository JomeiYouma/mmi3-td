import { DateTime } from 'luxon'
import { BaseCommand, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import DispatchReleaseAlerts from '#jobs/dispatch_release_alerts'
import releaseAlertService from '#services/release_alert_service'
import { frenchDateInWords } from '#transformers/movie_transformer'
import { todayInParis } from '#utils/dates'

/**
 * Send the release alerts of the day by hand.
 *
 * Thin wrapper: without option it dispatches DispatchReleaseAlerts, the
 * same job as the 08:00 schedule, so the same retries and the same
 * duplicate protection apply: running it twice, or after the scheduled
 * run, sends no email twice. --dry-run only reads the shared selection.
 */
export default class NotifyMovieReleases extends BaseCommand {
  static commandName = 'notify:movie-releases'
  static description =
    'Envoie maintenant, via la queue, les alertes des films qui sortent aujourd’hui (ou les liste avec --dry-run)'

  static help = [
    'Met en file l’envoi des alertes du jour (job DispatchReleaseAlerts, le worker envoie) :',
    '  {{ binaryName }} notify:movie-releases',
    'Liste les alertes à envoyer (film → email) sans rien envoyer :',
    '  {{ binaryName }} notify:movie-releases --dry-run',
  ]

  static options: CommandOptions = {
    startApp: true,
  }

  @flags.boolean({ description: 'Liste les alertes à envoyer sans rien envoyer ni mettre en file' })
  declare dryRun?: boolean

  async run() {
    const today = todayInParis()
    const todayText = frenchDateInWords(DateTime.fromISO(today))

    let follows
    try {
      follows = await releaseAlertService.due(today)
    } catch (error) {
      return this.fail(`Impossible de lire les alertes à envoyer : ${reason(error)}.`)
    }

    if (follows.length === 0) {
      this.logger.info(`Aucune alerte de sortie à envoyer (aujourd’hui : ${todayText}).`)
      return
    }

    if (this.dryRun) {
      this.logger.info(
        `${follows.length} alerte(s) de sortie à envoyer (aujourd’hui : ${todayText}). ` +
          'Simulation : rien n’est envoyé ni mis en file.'
      )
      const table = this.ui.table()
      table.head(['Film', 'Sortie', 'Email'])
      for (const follow of follows) {
        const releaseDate = follow.movie.releaseDate!
        const late = releaseDate.toISODate()! < today ? ' (en retard)' : ''
        table.row([
          `${follow.movie.id} « ${follow.movie.title} »`,
          `${frenchDateInWords(releaseDate)}${late}`,
          follow.user.email,
        ])
      }
      table.render()
      return
    }

    try {
      const { jobId } = await DispatchReleaseAlerts.dispatch({}).run()
      this.logger.success(
        `${follows.length} alerte(s) de sortie à envoyer : envoi mis en file ` +
          `(queue mails, job DispatchReleaseAlerts ${jobId}). Le worker crée un job d’envoi ` +
          'par email ; une alerte déjà en file ou déjà envoyée n’est pas renvoyée.'
      )
    } catch (error) {
      return this.fail(
        `Échec de la mise en file de l’envoi : ${reason(error)}. Rien n’a été envoyé.`
      )
    }
  }

  private fail(message: string) {
    this.logger.error(message)
    this.exitCode = 1
  }
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
