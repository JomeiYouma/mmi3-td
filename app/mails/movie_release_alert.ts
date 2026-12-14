import env from '#start/env'
import { BaseMail } from '@adonisjs/mail'
import type Movie from '#models/movie'
import type User from '#models/user'
import { frenchDateInWords } from '#transformers/movie_transformer'

/**
 * Sent on the release day of a movie the user follows, by the
 * SendReleaseAlert job. "today" is the Paris date of the sending: an alert
 * sent late (a missed run, see MAX_DAYS_LATE) says "already in theaters"
 * instead of "out today".
 */
export default class MovieReleaseAlert extends BaseMail {
  subject: string

  constructor(
    private user: User,
    private movie: Movie,
    private today: string
  ) {
    super()
    this.subject = this.isLate
      ? `Déjà en salle : ${movie.title}`
      : `Sortie aujourd'hui : ${movie.title}`
  }

  /**
   * True when the alert goes out after the release day.
   */
  get isLate(): boolean {
    const releaseDate = this.movie.releaseDate?.toISODate() ?? null
    return releaseDate !== null && releaseDate < this.today
  }

  /**
   * Absolute link, built from APP_URL: the mail is rendered in the queue
   * worker, where the router is never committed (see
   * MovieFollowConfirmation).
   */
  get movieUrl(): string {
    return new URL(`/movies/${this.movie.id}`, env.get('APP_URL')).href
  }

  prepare() {
    const releaseDateText = this.movie.releaseDate
      ? frenchDateInWords(this.movie.releaseDate)
      : null
    const announcement = this.isLate
      ? `est sorti en salle le ${releaseDateText}.`
      : `sort aujourd'hui en salle (${releaseDateText}).`

    this.message
      .to(this.user.email, this.user.fullName || undefined)
      .subject(this.subject)
      .htmlView('emails/movie_release_alert_html', {
        firstName: this.user.firstName,
        movieTitle: this.movie.title,
        isLate: this.isLate,
        releaseDateText,
        movieUrl: this.movieUrl,
      })
      .text(
        [
          `Bonjour${this.user.firstName ? ` ${this.user.firstName}` : ''},`,
          '',
          `« ${this.movie.title} », que vous suivez, ${announcement}`,
          '',
          `Voir la fiche du film : ${this.movieUrl}`,
          '',
          'Vous recevez cet email une seule fois, car vous suivez ce film sur Ciné-club.',
          '',
          "L'équipe Ciné-club",
        ].join('\n')
      )
  }
}
