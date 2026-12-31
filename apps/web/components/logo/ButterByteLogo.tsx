"use client";

import { useEffect, useId, useRef, type ComponentPropsWithoutRef } from "react";
import "./ButterByteLogo.css";

export type LogoMotion = "still" | "rows" | "drip" | "tuck" | "nibble" | "shuffle" | "fill" | "eaten";

export type ButterByteLogoProps = Omit<ComponentPropsWithoutRef<"svg">, "children"> & {
  /** Which animation to play. "tuck" reacts to hover and focus, also of the link or button around it. */
  motion?: LogoMotion;
  /** "zinc" is the dark version for butter backgrounds. */
  tone?: "color" | "zinc";
  size?: number | string;
  /** What screen readers say. Pass "" when the name is already written next to the logo. */
  label?: string;
  /** Called when a one-time animation (rows, drip, nibble, eaten) has finished, or at once if motion is turned off. */
  onDone?: () => void;
};

const FULL = "M0 0H256V256H0Z";
const BAR =
  "M4 20A16 16 0 0 1 20 4L108 4A16 16 0 0 1 124 20L124 44A16 16 0 0 1 108 60L20 60A16 16 0 0 1 4 44Z";
const HALF =
  "M4 144A12 12 0 0 1 16 132L16 132A12 12 0 0 1 28 144L28 176A12 12 0 0 1 16 188L16 188A12 12 0 0 1 4 176Z";
const SQUARE =
  "M4 212A16 16 0 0 1 20 196L44 196A16 16 0 0 1 60 212L60 236A16 16 0 0 1 44 252L20 252A16 16 0 0 1 4 236Z";
const BODY =
  "M4 84A16 16 0 0 1 20 68L172 68A16 16 0 0 1 188 84L188 108A24 24 0 0 0 212 132L236 132A16 16 0 0 1 252 148L252 204A48 48 0 0 1 204 252L84 252A16 16 0 0 1 68 236L68 212A16 16 0 0 1 84 196L192 196A4 4 0 0 0 196 192L196 192A4 4 0 0 0 192 188L52 188A16 16 0 0 1 36 172L36 148A16 16 0 0 1 52 132L128 132A4 4 0 0 0 132 128L132 128A4 4 0 0 0 128 124L20 124A16 16 0 0 1 4 108Z";
const BITE =
  "M132 20A16 16 0 0 1 148 4L204 4A48 48 0 0 1 252 52L252 108A16 16 0 0 1 236 124L212 124A16 16 0 0 1 196 108L196 84A24 24 0 0 0 172 60L148 60A16 16 0 0 1 132 44Z";

const ONE_TIME: LogoMotion[] = ["rows", "drip", "nibble", "eaten"];

const Bar = () => <path className="bar butter" d={BAR} />;
const Half = () => <path className="half butter" d={HALF} />;
const Square = () => <path className="square butter" d={SQUARE} />;
const Body = () => <path className="body butter" d={BODY} />;
const Bite = () => <path className="crumb bite" d={BITE} />;

const Icon = () => (
  <>
    <Bar />
    <Half />
    <Square />
    <Body />
    <Bite />
  </>
);

function Rows({ id }: { id: string }) {
  return (
    <>
      <mask id={id} maskUnits="userSpaceOnUse" x={0} y={0} width={256} height={256}>
        <g fill="#fff">
          <path className="done" d={FULL} />
          <g className="grow-4">
            <rect x={68} y={196} width={300} height={56} rx={16} />
          </g>
          <g className="grow-3">
            <rect x={36} y={132} width={300} height={56} rx={16} />
            <rect x={52} y={187} width={300} height={10} />
          </g>
          <g className="grow-2">
            <rect x={4} y={68} width={300} height={56} rx={16} />
            <rect x={20} y={123} width={300} height={10} />
          </g>
        </g>
      </mask>
      <g mask={`url(#${id})`}>
        <Body />
      </g>
      <Bar />
      <Half />
      <Square />
      <Bite />
    </>
  );
}

function Fill({ id }: { id: string }) {
  return (
    <>
      <clipPath id={id}>
        <path className="level" d="M0 0H256V512H0Z" />
      </clipPath>
      <g className="ghost">
        <Icon />
      </g>
      <g clipPath={`url(#${id})`}>
        <Icon />
      </g>
    </>
  );
}

function Eaten({ id }: { id: string }) {
  return (
    <>
      <mask id={id} maskUnits="userSpaceOnUse" x={0} y={0} width={256} height={256}>
        <g fill="#fff">
          <path className="whole" d={FULL} />
          <g className="left-1">
            <rect x={-300} y={4} width={596} height={56} rx={16} />
            <rect x={-300} y={59} width={580} height={10} />
          </g>
          <g className="left-2">
            <rect x={-300} y={68} width={596} height={56} rx={16} />
            <rect x={-300} y={123} width={580} height={10} />
          </g>
          <g className="left-3">
            <rect x={-300} y={132} width={596} height={56} rx={16} />
            <rect x={-300} y={187} width={580} height={10} />
          </g>
          <g className="left-4">
            <rect x={-300} y={196} width={596} height={56} rx={16} />
          </g>
        </g>
      </mask>
      <g mask={`url(#${id})`}>
        <Bar />
        <Half />
        <Body />
      </g>
      <Bite />
      <Square />
    </>
  );
}

export function ButterByteLogo({
  motion = "still",
  tone = "color",
  size = 96,
  label = "butter-byte",
  onDone,
  className = "",
  ...rest
}: ButterByteLogoProps) {
  const svg = useRef<SVGSVGElement>(null);
  const done = useRef(onDone);
  // Every logo on the page needs its own mask id.
  const id = `bb-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;

  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  useEffect(() => {
    if (!svg.current || !ONE_TIME.includes(motion)) return;
    let active = true;
    const running = svg.current.getAnimations({ subtree: true }).map((animation) => animation.finished);
    Promise.allSettled(running).then(() => {
      if (active) done.current?.();
    });
    return () => {
      active = false;
    };
  }, [motion]);

  return (
    <svg
      key={motion}
      ref={svg}
      className={`bb-logo bb-${motion} ${className}`.trim()}
      data-tone={tone}
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="none"
      role={label ? "img" : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
      {...rest}
    >
      {motion === "rows" ? (
        <Rows id={id} />
      ) : motion === "fill" ? (
        <Fill id={id} />
      ) : motion === "eaten" ? (
        <Eaten id={id} />
      ) : (
        <Icon />
      )}
    </svg>
  );
}
