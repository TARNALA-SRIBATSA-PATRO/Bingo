// Shown while a rarely used screen or sheet loads on demand (React.lazy). The same spinner as the
// update notice; a short delay keeps it from flashing on a fast load.
export default function RouteLoading({ inline = false }) {
  return (
    <div className={`route-loading${inline ? ' is-inline' : ''}`} role="status" aria-label="Loading">
      <div className="update-toast-spinner" />
    </div>
  );
}
