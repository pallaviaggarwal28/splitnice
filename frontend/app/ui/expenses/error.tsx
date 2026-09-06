export default function ErrorMessage({ field, error }: { field: string, error: string[] | string }) {

    return (
        <div id={field} aria-live="polite" className="mt-2 text-sm text-red-500">
            {Array.isArray(error)
                ? error.map((error: string) => (<p key={error}>{error}</p>))
                : <p key={error}>{error}</p>
            }
        </div>
    )
}