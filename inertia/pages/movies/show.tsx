import { type Data } from '@generated/data'
import { type InertiaProps } from '~/types'
import { Form, Link } from '@adonisjs/inertia/react'

type PageProps = InertiaProps<{ movie: Data.Movie; isFollowing: boolean }>

export default function MovieShow({ movie, isFollowing, user }: PageProps) {
  return (
    <article className="movie-detail">
      {movie.backdropUrl && (
        <div className="backdrop">
          <img src={movie.backdropUrl} alt="" />
        </div>
      )}

      <div className="movie-detail-body">
        {movie.posterUrl && <img className="poster" src={movie.posterUrl} alt={movie.title} />}

        <div>
          <Link route="movies.index" className="back-link">
            ‹ Retour aux films
          </Link>

          <h1>{movie.title}</h1>
          {movie.originalTitle && movie.originalTitle !== movie.title && (
            <p className="original-title">Titre original : {movie.originalTitle}</p>
          )}

          <ul className="meta">
            <li>{movie.releaseDate ?? 'Date inconnue'}</li>
            <li>
              {movie.voteAverage.toFixed(1)}/10 ({movie.voteCount} votes)
            </li>
            {movie.originalLanguage && <li>{movie.originalLanguage.toUpperCase()}</li>}
          </ul>

          <p className="overview">{movie.overview || 'Aucun synopsis disponible.'}</p>

          {/* Only for a movie not released yet: the server applies the same rule. */}
          {movie.isUpcoming && (
            <div className="follow">
              {movie.releaseDateText && (
                <p className="follow-date">Sortie en salle le {movie.releaseDateText}</p>
              )}
              {!user ? (
                <p>
                  <Link route="session.create">Connectez-vous</Link> pour être averti par email à sa
                  sortie.
                </p>
              ) : isFollowing ? (
                <Form route="movies.unfollow" routeParams={{ id: movie.id }}>
                  {({ processing }) => (
                    <button type="submit" className="button-secondary" disabled={processing}>
                      Ne plus suivre
                    </button>
                  )}
                </Form>
              ) : (
                <Form route="movies.follow" routeParams={{ id: movie.id }}>
                  {({ processing }) => (
                    <button type="submit" disabled={processing}>
                      M&apos;avertir à la sortie
                    </button>
                  )}
                </Form>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  )
}
