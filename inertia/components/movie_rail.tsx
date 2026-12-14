import MovieCard, { type MovieCardDisplay } from '~/components/movie_card'
import { type Data } from '@generated/data'
import { Link } from '@adonisjs/inertia/react'

type MovieRailProps = {
  title: string
  movies: Data.Movie.Variants['toSummary'][]
  /** Show the "Tout voir" link to the catalogue (default: true). */
  showAllLink?: boolean
  /** What each card shows under the title (default: year and rating). */
  cardDisplay?: MovieCardDisplay
}

export default function MovieRail({
  title,
  movies,
  showAllLink = true,
  cardDisplay = 'rating',
}: MovieRailProps) {
  if (movies.length === 0) {
    return null
  }

  return (
    <section className="rail">
      <div className="rail-header">
        <h2>{title}</h2>
        {showAllLink && <Link route="movies.index">Tout voir ›</Link>}
      </div>

      <ul className="movie-grid">
        {movies.map((movie) => (
          <li key={movie.id}>
            <MovieCard movie={movie} display={cardDisplay} />
          </li>
        ))}
      </ul>
    </section>
  )
}
