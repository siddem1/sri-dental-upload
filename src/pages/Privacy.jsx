import "./PublicPages.css";

function Privacy() {
    return (
        <section className="section">
          <div className="container privacy-content">
            <h1>Privacy Notice</h1>
            <p>
                This is demonstration version of the Sri Dental
                appointment management  system.
            </p>
            <p>
                please do not enter real patient information.
                The current frontend does not store appointment
                details in a database or send WhatsApp messages. 
            </p>
            <p>
                The clinic's official privacy policy will be added
                before live deployment.
            </p>
          </div>
        </section>
    )
}

export default Privacy;