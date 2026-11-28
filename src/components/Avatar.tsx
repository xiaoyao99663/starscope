import { useState } from 'react'

interface Props {
  src: string
  name: string
  size?: number
  className?: string
}

export default function Avatar({ src, name, size = 44, className = '' }: Props) {
  const [failed, setFailed] = useState(false)
  const style = { width: size, height: size }
  if (failed || !src) {
    return (
      <span className={`avatar avatar-fallback ${className}`} style={style} aria-hidden="true">
        {name.slice(0, 1).toUpperCase()}
      </span>
    )
  }
  return (
    <img
      className={`avatar ${className}`}
      style={style}
      src={src}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  )
}
