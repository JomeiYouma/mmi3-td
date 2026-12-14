import env from '#start/env'
import { BaseMail } from '@adonisjs/mail'
import type Movie from '#models/movie'
import type User from '#models/user'
import { frenchDateInWords } from '#transformers/movie_transformer'

/**
 * Sent when a user follows an upcoming movie: confirms the follow and
 * says when the movie comes out. Sent by the SendFollowConfirmation job,
 * never from the HTTP request.
 */
export default class MovieFollowConfirmation extends BaseMail {
  subject: string

  constructor(
    private user: User,
    private movie: Movie
  ) {
    super()
    this.subject = `Vous suivez « ${movie.title} »`
  }

  /**
   * Absolute link for the email. Built from APP_URL and not with the
   * router's URL builder: the mail is rendered in the queue worker, an
   * ace process where the router is never committed.
   */
  get movieUrl(): string {
    return new URL(`/movies/${this.movie.id}`, env.get('APP_URL')).href
  }

  /**
   * Called when the email is sent. The HTML body is an Edge template,
   * which escapes the movie title; the plain text body needs no escaping
   * and is built here.
   */
  prepare() {
    const releaseDateText = this.movie.releaseDate
      ? frenchDateInWords(this.movie.releaseDate)
      : null

    this.message
      .to(this.user.email, this.user.fullName || undefined)
      .subject(this.subject)
      .htmlView('emails/movie_follow_confirmation_html', {
        firstName: this.user.firstName,
        movieTitle: this.movie.title,
        releaseDateText,
        movieUrl: this.movieUrl,
      })
      .text(
        [
          `Bonjour${this.user.firstName ? ` ${this.user.firstName}` : ''},`,
          '',
          `Vous suivez désormais « ${this.movie.title} ».`,
          releaseDateText
            ? `Sortie prévue en salle le ${releaseDateText} : nous vous enverrons un email ce jour-là.`
            : 'Nous vous enverrons un email dès sa sortie en salle.',
          '',
          `Voir la fiche du film : ${this.movieUrl}`,
          '',
          'Pour ne plus être averti, cliquez sur « Ne plus suivre » sur la fiche du film.',
          '',
          "L'équipe Ciné-club",
        ].join('\n')
      )
  }
}
