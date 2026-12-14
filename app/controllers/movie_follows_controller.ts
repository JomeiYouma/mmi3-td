import Movie from '#models/movie'
import movieFollowService from '#services/movie_follow_service'
import type { HttpContext } from '@adonisjs/core/http'

/**
 * Follow / unfollow an upcoming movie to get an email on its release.
 * Both routes sit behind the auth middleware.
 */
export default class MovieFollowsController {
  async store({ params, auth, session, response }: HttpContext) {
    const movie = await Movie.findOrFail(params.id)
    const result = await movieFollowService.follow(auth.getUserOrFail(), movie)

    switch (result) {
      case 'released':
        session.flash(
          'error',
          `« ${movie.title} » est déjà sorti : il n'est plus possible de le suivre.`
        )
        break
      case 'already_following':
        session.flash('success', `Vous suivez déjà « ${movie.title} ».`)
        break
      case 'followed':
        session.flash(
          'success',
          `Vous serez averti par email de la sortie de « ${movie.title} ». Un email de confirmation va vous être envoyé.`
        )
        break
    }

    return response.redirect().toRoute('movies.show', { id: movie.id })
  }

  async destroy({ params, auth, session, response }: HttpContext) {
    const movie = await Movie.findOrFail(params.id)
    const deleted = await movieFollowService.unfollow(auth.getUserOrFail(), movie.id)

    if (deleted) {
      session.flash('success', `Vous ne suivez plus « ${movie.title} ».`)
    }

    return response.redirect().toRoute('movies.show', { id: movie.id })
  }
}
