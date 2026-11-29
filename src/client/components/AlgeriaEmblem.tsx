export const AlgeriaMark = ({ size = 22 }: { size?: number }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="12" height="24" fill="#006233" />
      <rect x="12" width="12" height="24" fill="#FFFFFF" />
      <rect
        x="0.5"
        y="0.5"
        width="23"
        height="23"
        rx="2.5"
        stroke="#000000"
        strokeOpacity="0.15"
      />
      <path
        d="M14 7.2C11.4 7.2 9.3 9.3 9.3 12C9.3 14.7 11.4 16.8 14 16.8C15.1 16.8 16.1 16.4 16.9 15.8C15.8 17.1 14.2 17.9 12.4 17.9C9.1 17.9 6.5 15.3 6.5 12C6.5 8.7 9.1 6.1 12.4 6.1C14.2 6.1 15.8 6.9 16.9 8.2C16.1 7.6 15.1 7.2 14 7.2Z"
        fill="#D21034"
      />
      <polygon
        points="14.6,9.7 15.1,11.2 16.7,11.2 15.4,12.1 15.9,13.6 14.6,12.7 13.3,13.6 13.8,12.1 12.5,11.2 14.1,11.2"
        fill="#D21034"
      />
    </svg>
  );
};
