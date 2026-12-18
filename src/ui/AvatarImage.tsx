/**
 * A user's picture (32 x 32 pixels, 16 colours) drawn at any size, every pixel a sharp square.
 * Used by the settings page and the popup.
 */
import { useEffect, useRef } from 'preact/hooks';
import { AVATAR_SIDE, avatarToRgba, decodeAvatar, type Avatar, type AvatarBody } from '../core/avatar';

export function AvatarImage(props: {
  /** As it travels (`AvatarBody`) or as it is worked on (`Avatar`). */
  avatar: AvatarBody | Avatar;
  size: number;
  round?: boolean;
  label?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const picture = 'pixels' in props.avatar && typeof props.avatar.pixels !== 'string'
    ? (props.avatar as Avatar)
    : decodeAvatar(props.avatar as AvatarBody);

  useEffect(() => {
    const context = ref.current?.getContext('2d');
    if (!context || !picture) return;
    const image = context.createImageData(AVATAR_SIDE, AVATAR_SIDE);
    image.data.set(avatarToRgba(picture));
    context.putImageData(image, 0, 0);
  });

  if (!picture) return null;
  return (
    <canvas
      ref={ref}
      class={`avatar-img${props.round ? ' round' : ''}`}
      width={AVATAR_SIDE}
      height={AVATAR_SIDE}
      role="img"
      aria-label={props.label}
      style={{ width: `${props.size}px`, height: `${props.size}px` }}
    />
  );
}
